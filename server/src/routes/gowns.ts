import { randomUUID } from 'node:crypto';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { now } from '../db/index.ts';
import { currencyMap, fromMinor, toMinor } from '../lib/money.ts';

interface GownRow {
  id: string;
  collection: string;
  name_ar: string;
  name_en: string;
  price_minor: number | null;
  currency: string | null;
  visible: number;
  sort: number;
}

interface FittingBody {
  gownId: string;
  name: string;
  phone: string;
  eventDate?: string;
  color?: string;
  fabric?: string;
  veil?: boolean;
  note?: string;
}

/** Tells the shop about a new request. A mail problem is logged and never reaches the customer. */
function tellShop(ctx: AppContext, log: FastifyBaseLogger, gown: { name_ar: string }, body: FittingBody) {
  const { config, mailer } = ctx;
  if (!config.bookingEmail) return;
  const lines = [
    `الاسم: ${body.name.trim()}`,
    `الهاتف: ${body.phone.trim()}`,
    `الفستان: ${gown.name_ar}`,
    body.eventDate && `تاريخ المناسبة: ${body.eventDate}`,
    '',
    `التفاصيل في لوحة التحكم: ${config.publicUrl}/admin/`,
  ];
  mailer({
    to: config.bookingEmail,
    subject: `طلب موعد قياس جديد: ${gown.name_ar}`,
    text: lines.filter((line) => line !== undefined).join('\n'),
  }).catch((error) => log.error(error, 'The fitting request was saved but its email was not sent'));
}

/** Public side of the 3D website. */
export function gownRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;

  app.get('/v1/gowns', async () => {
    const currencies = currencyMap(db);
    const rows = db.all<GownRow>('SELECT * FROM gowns WHERE visible = 1 ORDER BY sort');
    return {
      gowns: rows.map((row) => {
        const currency = row.currency ? currencies.get(row.currency) : undefined;
        return {
          id: row.id,
          collection: row.collection,
          name: { ar: row.name_ar, en: row.name_en },
          price: row.price_minor && currency
            ? { amount: fromMinor(row.price_minor, currency.decimals), symbol: { ar: currency.symbol_ar, en: currency.symbol_en } }
            : null,
        };
      }),
    };
  });

  app.post<{ Body: FittingBody }>(
    '/v1/fittings',
    {
      config: { rateLimit: { max: Math.min(5, ctx.config.authRateLimit), timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['gownId', 'name', 'phone'],
          additionalProperties: false,
          properties: {
            gownId: { type: 'string', maxLength: 40 },
            name: { type: 'string', pattern: '\\S', maxLength: 80 },
            phone: { type: 'string', pattern: '^\\+?[0-9 ()-]{7,20}$' },
            eventDate: { type: 'string', format: 'date' },
            color: { type: 'string', maxLength: 40 },
            fabric: { type: 'string', maxLength: 40 },
            veil: { type: 'boolean' },
            note: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (request, reply) => {
      const { body } = request;
      const gown = db.get<{ name_ar: string }>('SELECT name_ar FROM gowns WHERE id = ? AND visible = 1', body.gownId);
      if (!gown) throw new ApiError(404, 'gown_not_found');
      db.run(
        `INSERT INTO fitting_requests (id, gown_id, name, phone, event_date, color, fabric, veil, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(), body.gownId, body.name.trim(), body.phone.trim(), body.eventDate ?? null, body.color ?? null,
        body.fabric ?? null, body.veil ? 1 : 0, body.note?.trim() || null, now(),
      );
      tellShop(ctx, request.log, gown, body);
      reply.code(201);
      return { ok: true };
    },
  );
}

/** Staff side. Registered inside the guarded admin scope. */
export function gownAdminRoutes(admin: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;

  admin.get('/admin/api/gowns', async () => {
    const currencies = currencyMap(db);
    return {
      gowns: db.all<GownRow>('SELECT * FROM gowns ORDER BY sort').map((row) => ({
        ...row,
        price: row.price_minor && row.currency ? fromMinor(row.price_minor, currencies.get(row.currency)?.decimals ?? 2) : null,
      })),
    };
  });

  admin.put<{ Params: { id: string }; Body: { price: number | null; currency: string | null; visible: boolean } }>(
    '/admin/api/gowns/:id',
    {
      schema: {
        body: {
          type: 'object',
          required: ['price', 'currency', 'visible'],
          properties: {
            price: { type: ['number', 'null'], exclusiveMinimum: 0 },
            currency: { type: ['string', 'null'] },
            visible: { type: 'boolean' },
          },
        },
      },
    },
    async (request) => {
      const { price, currency: code, visible } = request.body;
      const currency = code ? currencyMap(db).get(code) : undefined;
      if (price !== null && !currency) throw new ApiError(400, 'invalid_currency');
      const result = db.run(
        'UPDATE gowns SET price_minor = ?, currency = ?, visible = ? WHERE id = ?',
        price !== null && currency ? toMinor(price, currency.decimals) : null, price !== null ? code : null, visible ? 1 : 0, request.params.id,
      );
      if (result.changes === 0) throw new ApiError(404, 'gown_not_found');
      return { ok: true };
    },
  );

  admin.get('/admin/api/fittings', async () => ({
    fittings: db.all(
      `SELECT f.*, g.name_ar, g.name_en FROM fitting_requests f JOIN gowns g ON g.id = f.gown_id
       ORDER BY f.status = 'new' DESC, f.created_at DESC LIMIT 200`,
    ),
  }));

  admin.get('/admin/api/fittings/new', async () =>
    db.get(`SELECT COUNT(*) AS count FROM fitting_requests WHERE status = 'new'`),
  );

  admin.put<{ Params: { id: string }; Body: { status: string } }>(
    '/admin/api/fittings/:id',
    { schema: { body: { type: 'object', required: ['status'], properties: { status: { enum: ['new', 'contacted', 'done'] } } } } },
    async (request) => {
      const result = db.run('UPDATE fitting_requests SET status = ? WHERE id = ?', request.body.status, request.params.id);
      if (result.changes === 0) throw new ApiError(404, 'fitting_not_found');
      return { ok: true };
    },
  );

  admin.delete<{ Params: { id: string } }>('/admin/api/fittings/:id', async (request) => {
    db.run('DELETE FROM fitting_requests WHERE id = ?', request.params.id);
    return { ok: true };
  });
}
