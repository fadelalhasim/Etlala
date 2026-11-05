import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';
import { ApiError } from '../context.ts';
import { now } from '../db/index.ts';
import { BODY_SHAPES } from '../engine/data.ts';
import { isWebUrl } from '../lib/security.ts';
import { demoImageSvg } from '../services/demoImages.ts';
import { createLook, deleteLook, getLook, listLooks, setSaved, swapItem, type LookInput } from '../services/looks.ts';
import { userGuard } from './account.ts';

/** Suggested budgets in USD, shown as rounded figures in each currency. */
const BUDGET_STEPS_USD = [100, 200, 400, 800];

const tidy = (amount: number) => {
  const step = amount >= 1000 ? 100 : amount >= 100 ? 50 : amount >= 10 ? 5 : 1;
  return Math.max(step, Math.round(amount / step) * step);
};

export function catalogRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;
  const guard = userGuard(ctx);

  /** Everything the app needs to draw its forms. Admin edits show up here. */
  app.get('/v1/meta', async () => {
    const currencies = db.all<{
      code: string; decimals: number; usd_rate: number; symbol_ar: string; symbol_en: string; name_ar: string; name_en: string;
    }>('SELECT * FROM currencies WHERE active = 1 ORDER BY code = \'SAR\' DESC, code');
    return {
      brand: { ar: ctx.config.brandAr, en: ctx.config.brandEn },
      occasions: db
        .all<{ id: string; name_ar: string; name_en: string }>('SELECT * FROM occasions WHERE active = 1 ORDER BY sort')
        .map((row) => ({ id: row.id, name: { ar: row.name_ar, en: row.name_en } })),
      currencies: currencies.map((row) => ({
        code: row.code,
        decimals: row.decimals,
        symbol: { ar: row.symbol_ar, en: row.symbol_en },
        name: { ar: row.name_ar, en: row.name_en },
        budgetPresets: BUDGET_STEPS_USD.map((usd) => tidy(usd / row.usd_rate)),
      })),
      bodyShapes: BODY_SHAPES,
    };
  });

  app.post<{ Body: LookInput }>(
    '/v1/looks',
    {
      preHandler: guard,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['occasion', 'budget', 'currency'],
          additionalProperties: false,
          properties: {
            occasion: { type: 'string', maxLength: 40 },
            budget: { type: 'number', exclusiveMinimum: 0, maximum: 100_000_000 },
            currency: { type: 'string', pattern: '^[A-Z]{3}$' },
          },
        },
      },
    },
    async (request, reply) => {
      reply.code(201);
      return createLook(ctx, request.userId, request.body);
    },
  );

  app.get('/v1/looks', { preHandler: guard }, async (request) => ({ looks: listLooks(ctx, request.userId) }));

  app.get<{ Params: { id: string } }>('/v1/looks/:id', { preHandler: guard }, async (request) =>
    getLook(ctx, request.userId, request.params.id),
  );

  app.patch<{ Params: { id: string }; Body: { saved: boolean } }>(
    '/v1/looks/:id',
    {
      preHandler: guard,
      schema: { body: { type: 'object', required: ['saved'], properties: { saved: { type: 'boolean' } } } },
    },
    async (request) => setSaved(ctx, request.userId, request.params.id, request.body.saved),
  );

  app.post<{ Params: { id: string }; Body: { slot: string; productId: string } }>(
    '/v1/looks/:id/swap',
    {
      preHandler: guard,
      schema: {
        body: {
          type: 'object',
          required: ['slot', 'productId'],
          properties: { slot: { type: 'string', maxLength: 30 }, productId: { type: 'string', maxLength: 80 } },
        },
      },
    },
    async (request) => swapItem(ctx, request.userId, request.params.id, request.body.slot, request.body.productId),
  );

  app.delete<{ Params: { id: string } }>('/v1/looks/:id', { preHandler: guard }, async (request, reply) => {
    deleteLook(ctx, request.userId, request.params.id);
    reply.code(204);
  });

  /** Counts the click, adds the affiliate tag, then sends the customer to the store. */
  app.get<{ Params: { productId: string }; Querystring: { l?: string } }>('/r/:productId', async (request, reply) => {
    const product = db.get<{ id: string; store_id: string; buy_url: string; affiliate_template: string | null }>(
      `SELECT p.id, p.store_id, p.buy_url, s.affiliate_template
       FROM products p JOIN stores s ON s.id = p.store_id WHERE p.id = ?`,
      request.params.productId,
    );
    if (!product) throw new ApiError(404, 'product_not_found');

    const look = request.query.l ? db.get<{ id: string }>('SELECT id FROM looks WHERE id = ?', request.query.l) : undefined;
    db.run(
      'INSERT INTO clicks (product_id, store_id, look_id, created_at) VALUES (?, ?, ?, ?)',
      product.id, product.store_id, look?.id ?? null, now(),
    );

    const template = product.affiliate_template;
    const target = template
      ? template.replaceAll('{encoded_url}', encodeURIComponent(product.buy_url)).replaceAll('{url}', product.buy_url)
      : product.buy_url;
    // Links only come from our database, and are checked again so this can never be abused.
    reply.redirect(isWebUrl(target) ? target : product.buy_url, 302);
  });

  app.get<{ Params: { shape: string; file: string } }>('/demo-img/:shape/:file', async (request, reply) => {
    const svg = demoImageSvg(request.params.shape, request.params.file.replace(/\.svg$/, ''));
    if (!svg) throw new ApiError(404, 'not_found');
    reply.type('image/svg+xml').header('cache-control', 'public, max-age=86400');
    return svg;
  });
}

