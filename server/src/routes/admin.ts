import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { clearDemoCatalog } from '../db/demoCatalog.ts';
import { now } from '../db/index.ts';
import { getSetting } from '../db/reference.ts';
import { CATEGORIES, COLORS, LENGTHS, SILHOUETTES } from '../engine/data.ts';
import { currencyMap, fromMinor, toMinor } from '../lib/money.ts';
import { DUMMY_HASH, isWebUrl, signToken, verifyPassword, verifyToken } from '../lib/security.ts';
import { addCredits } from '../services/credits.ts';
import { importProducts, syncStoreFeed } from '../services/importer.ts';
import { rentalAdminRoutes } from './rentals.ts';
import { shopOwnerRoutes } from './shops.ts';
import { publicShop, shopById } from '../services/shops.ts';

const COOKIE = 'admin_session';
const PAGE_SIZE = 50;

interface ProductBody {
  store_id: string;
  section: 'women' | 'men';
  category: string;
  name_ar: string;
  name_en: string;
  brand?: string | null;
  price: number;
  currency: string;
  color: string;
  silhouette?: string | null;
  length?: string | null;
  formality: number;
  occasions: string[];
  modest: boolean;
  image_url: string;
  buy_url: string;
  status: 'active' | 'review' | 'hidden';
}

const productSchema = {
  type: 'object',
  required: ['store_id', 'section', 'category', 'name_ar', 'name_en', 'price', 'currency', 'color', 'formality', 'occasions', 'modest', 'image_url', 'buy_url', 'status'],
  additionalProperties: false,
  properties: {
    store_id: { type: 'string' },
    section: { enum: ['women', 'men'] },
    category: { type: 'string' },
    name_ar: { type: 'string', minLength: 1, maxLength: 200 },
    name_en: { type: 'string', minLength: 1, maxLength: 200 },
    brand: { type: ['string', 'null'], maxLength: 100 },
    price: { type: 'number', exclusiveMinimum: 0 },
    currency: { type: 'string' },
    color: { type: 'string' },
    silhouette: { type: ['string', 'null'] },
    length: { type: ['string', 'null'] },
    formality: { type: 'integer', minimum: 1, maximum: 5 },
    occasions: { type: 'array', items: { type: 'string' }, maxItems: 20 },
    modest: { type: 'boolean' },
    image_url: { type: 'string', maxLength: 2000 },
    buy_url: { type: 'string', maxLength: 2000 },
    status: { enum: ['active', 'review', 'hidden'] },
  },
};

const STAFF_PATHS = ['/admin/api/me', '/admin/api/items', '/admin/api/reservations', '/admin/api/shop'];

export function adminRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, config } = ctx;

  const guard = async (request: FastifyRequest) => {
    const token = request.cookies[COOKIE];
    const claims = token ? await verifyToken(token, config.jwtSecret, 'admin') : null;
    const admin = claims && db.get<{ token_version: number; shop_id: string | null }>('SELECT token_version, shop_id FROM admins WHERE id = ?', claims.sub);
    if (!claims || !admin || admin.token_version !== claims.tv) throw new ApiError(401, 'unauthorized');
    request.adminId = claims.sub;
    request.isOwner = !admin.shop_id;
    if (admin.shop_id) {
      // A shop's staff see their own shop's pages and nothing else.
      const path = request.url.split('?')[0];
      if (!STAFF_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) throw new ApiError(403, 'owner_only');
      request.shopId = admin.shop_id;
    } else {
      const picked = request.headers['x-shop-id'];
      request.shopId = typeof picked === 'string' && shopById(db, picked) ? picked : '';
    }
  };

  // Sign in ------------------------------------------------------------------
  app.post<{ Body: { email: string; password: string } }>(
    '/admin/api/login',
    {
      config: { rateLimit: { max: Math.min(10, config.authRateLimit), timeWindow: '1 minute' } },
      schema: { body: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } } },
    },
    async (request, reply) => {
      const admin = db.get<{ id: string; email: string; password_hash: string; token_version: number }>(
        'SELECT * FROM admins WHERE email = ?', request.body.email,
      );
      const valid = await verifyPassword(request.body.password, admin?.password_hash ?? DUMMY_HASH);
      if (!admin || !valid) throw new ApiError(401, 'invalid_credentials');
      const token = await signToken({ sub: admin.id, tv: admin.token_version, aud: 'admin' }, config.jwtSecret, '12h');
      reply.setCookie(COOKIE, token, {
        path: '/admin', httpOnly: true, sameSite: 'strict', secure: config.env === 'production', maxAge: 12 * 3600,
      });
      return { email: admin.email };
    },
  );

  app.post('/admin/api/logout', async (_request, reply) => {
    reply.clearCookie(COOKIE, { path: '/admin' });
    return { ok: true };
  });

  // Everything below needs a signed-in admin.
  app.register(async (admin) => {
    admin.addHook('preHandler', guard);
    rentalAdminRoutes(admin, ctx);
    admin.register(async (owner) => shopOwnerRoutes(owner, ctx));

    admin.get('/admin/api/me', async (request) => {
      const shop = request.shopId ? shopById(db, request.shopId) : undefined;
      return {
        ...db.get<{ email: string }>('SELECT email FROM admins WHERE id = ?', request.adminId),
        siteOnly: config.siteOnly,
        owner: request.isOwner,
        shop: shop ? { id: shop.id, ...publicShop(db, shop), paidUntil: shop.paid_until } : null,
      };
    });

    admin.get('/admin/api/overview', async () => {
      const count = (sql: string) => db.get<{ n: number }>(sql)!.n;
      const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
      const currencies = currencyMap(db);
      const paid = db.all<{ currency: string; total: number; n: number }>(
        `SELECT currency, SUM(amount_minor) AS total, COUNT(*) AS n FROM payments WHERE status = 'paid' AND is_sandbox = 0 GROUP BY currency`,
      );
      const revenueUsd = paid.reduce((sum, row) => {
        const currency = currencies.get(row.currency);
        return sum + (currency ? fromMinor(row.total, currency.decimals) * currency.usd_rate : 0);
      }, 0);
      const days = 14;
      const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
      return {
        users: count('SELECT COUNT(*) AS n FROM users'),
        usersWeek: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', weekAgo)!.n,
        looks: count('SELECT COUNT(*) AS n FROM looks'),
        looksWeek: db.get<{ n: number }>('SELECT COUNT(*) AS n FROM looks WHERE created_at >= ?', weekAgo)!.n,
        clicks: count('SELECT COUNT(*) AS n FROM clicks'),
        payments: paid.reduce((sum, row) => sum + row.n, 0),
        revenueUsd: Math.round(revenueUsd * 100) / 100,
        revenue: paid.map((row) => ({
          currency: row.currency,
          amount: fromMinor(row.total, currencies.get(row.currency)?.decimals ?? 2),
        })),
        products: {
          active: count(`SELECT COUNT(*) AS n FROM products WHERE status = 'active'`),
          review: count(`SELECT COUNT(*) AS n FROM products WHERE status = 'review'`),
          hidden: count(`SELECT COUNT(*) AS n FROM products WHERE status = 'hidden'`),
        },
        hasDemoData: count(`SELECT COUNT(*) AS n FROM products WHERE source = 'demo'`) > 0,
        paymentIssues: count(`SELECT COUNT(*) AS n FROM payments WHERE status = 'mismatch'`),
        daily: {
          since,
          days,
          looks: db.all<{ day: string; n: number }>(
            'SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM looks WHERE created_at >= ? GROUP BY day', since,
          ),
          clicks: db.all<{ day: string; n: number }>(
            'SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM clicks WHERE created_at >= ? GROUP BY day', since,
          ),
        },
        topOccasions: db.all(
          `SELECT o.name_ar, o.name_en, COUNT(*) AS n FROM looks l JOIN occasions o ON o.id = l.occasion
           GROUP BY l.occasion ORDER BY n DESC LIMIT 5`,
        ),
      };
    });

    admin.get('/admin/api/options', async () => ({
      categories: CATEGORIES,
      silhouettes: SILHOUETTES,
      lengths: LENGTHS,
      colors: Object.entries(COLORS).map(([key, value]) => ({ key, ar: value.ar, en: value.en, hex: value.hex })),
      occasions: db.all('SELECT id, name_ar, name_en FROM occasions ORDER BY sort'),
      stores: db.all('SELECT id, name_ar, name_en FROM stores ORDER BY name_en'),
      currencies: db.all('SELECT code, decimals FROM currencies WHERE active = 1'),
    }));

    // Products ---------------------------------------------------------------
    const productValues = (body: ProductBody) => {
      if (!db.get('SELECT id FROM stores WHERE id = ?', body.store_id)) throw new ApiError(400, 'invalid_store');
      const currency = currencyMap(db).get(body.currency);
      if (!currency) throw new ApiError(400, 'invalid_currency');
      if (!(CATEGORIES as readonly string[]).includes(body.category)) throw new ApiError(400, 'invalid_category');
      if (!(body.color in COLORS)) throw new ApiError(400, 'invalid_color');
      if (body.silhouette && !(SILHOUETTES as readonly string[]).includes(body.silhouette)) throw new ApiError(400, 'invalid_silhouette');
      if (body.length && !(LENGTHS as readonly string[]).includes(body.length)) throw new ApiError(400, 'invalid_length');
      if (!isWebUrl(body.buy_url)) throw new ApiError(400, 'invalid_buy_url');
      if (!isWebUrl(body.image_url) && !body.image_url.startsWith('/demo-img/')) throw new ApiError(400, 'invalid_image_url');
      if (body.status === 'active' && body.occasions.length === 0) throw new ApiError(400, 'occasions_required');
      return { priceMinor: toMinor(body.price, currency.decimals) };
    };

    admin.get<{ Querystring: Record<string, string | undefined> }>('/admin/api/products', async (request) => {
      const { q, status, section, category, store } = request.query;
      const page = Math.max(1, Number(request.query.page) || 1);
      const where: string[] = [];
      const params: string[] = [];
      const filter = (sql: string, value?: string) => {
        if (value) {
          where.push(sql);
          params.push(value);
        }
      };
      filter('p.status = ?', status);
      filter('p.section = ?', section);
      filter('p.category = ?', category);
      filter('p.store_id = ?', store);
      if (q) {
        where.push('(p.name_ar LIKE ? OR p.name_en LIKE ? OR p.brand LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM products p ${clause}`, ...params)!.n;
      const rows = db.all<{ occasions: string; modest: number; price_minor: number; currency: string; image_url: string }>(
        `SELECT p.*, s.name_ar AS store_ar, s.name_en AS store_en
         FROM products p JOIN stores s ON s.id = p.store_id ${clause}
         ORDER BY p.status = 'review' DESC, p.updated_at DESC LIMIT ? OFFSET ?`,
        ...params, PAGE_SIZE, (page - 1) * PAGE_SIZE,
      );
      const currencies = currencyMap(db);
      return {
        total,
        page,
        pageSize: PAGE_SIZE,
        products: rows.map((row) => ({
          ...row,
          occasions: JSON.parse(row.occasions),
          modest: row.modest === 1,
          price: fromMinor(row.price_minor, currencies.get(row.currency)?.decimals ?? 2),
          image: row.image_url.startsWith('/') ? `${config.publicUrl}${row.image_url}` : row.image_url,
        })),
      };
    });

    admin.post<{ Body: ProductBody }>('/admin/api/products', { schema: { body: productSchema } }, async (request, reply) => {
      const { body } = request;
      const { priceMinor } = productValues(body);
      const id = randomUUID();
      db.run(
        `INSERT INTO products (id, store_id, section, category, name_ar, name_en, brand, price_minor, currency, color,
           silhouette, length, formality, occasions, modest, image_url, buy_url, status, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`,
        id, body.store_id, body.section, body.category, body.name_ar, body.name_en, body.brand ?? null, priceMinor,
        body.currency, body.color, body.silhouette ?? null, body.length ?? null, body.formality,
        JSON.stringify(body.occasions), body.modest ? 1 : 0, body.image_url, body.buy_url, body.status, now(), now(),
      );
      reply.code(201);
      return { id };
    });

    admin.put<{ Params: { id: string }; Body: ProductBody }>(
      '/admin/api/products/:id',
      { schema: { body: productSchema } },
      async (request) => {
        const { body } = request;
        const { priceMinor } = productValues(body);
        const result = db.run(
          `UPDATE products SET store_id = ?, section = ?, category = ?, name_ar = ?, name_en = ?, brand = ?, price_minor = ?,
             currency = ?, color = ?, silhouette = ?, length = ?, formality = ?, occasions = ?, modest = ?, image_url = ?,
             buy_url = ?, status = ?, review_notes = NULL, updated_at = ? WHERE id = ?`,
          body.store_id, body.section, body.category, body.name_ar, body.name_en, body.brand ?? null, priceMinor,
          body.currency, body.color, body.silhouette ?? null, body.length ?? null, body.formality,
          JSON.stringify(body.occasions), body.modest ? 1 : 0, body.image_url, body.buy_url, body.status, now(),
          request.params.id,
        );
        if (result.changes === 0) throw new ApiError(404, 'product_not_found');
        return { ok: true };
      },
    );

    /** Tag and approve many products at once, mainly for items waiting in review. */
    admin.post<{ Body: { ids: string[]; status?: 'active' | 'hidden' | 'review'; occasions?: string[]; section?: 'women' | 'men' } }>(
      '/admin/api/products/bulk',
      {
        schema: {
          body: {
            type: 'object',
            required: ['ids'],
            additionalProperties: false,
            properties: {
              ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 500 },
              status: { enum: ['active', 'review', 'hidden'] },
              occasions: { type: 'array', items: { type: 'string' } },
              section: { enum: ['women', 'men'] },
            },
          },
        },
      },
      async (request) => {
        const { ids, status, occasions, section } = request.body;
        let updated = 0;
        const skipped: string[] = [];
        db.tx(() => {
          for (const id of ids) {
            const product = db.get<{ category: string; color: string; occasions: string }>(
              'SELECT category, color, occasions FROM products WHERE id = ?', id,
            );
            if (!product) continue;
            const nextOccasions = occasions ?? (JSON.parse(product.occasions) as string[]);
            // Unfinished products can never go live, so the engine only sees complete data.
            if (status === 'active' && (!product.category || !product.color || nextOccasions.length === 0)) {
              skipped.push(id);
              continue;
            }
            db.run(
              `UPDATE products SET status = COALESCE(?, status), section = COALESCE(?, section), occasions = ?,
                 review_notes = CASE WHEN ? = 'active' THEN NULL ELSE review_notes END, updated_at = ? WHERE id = ?`,
              status ?? null, section ?? null, JSON.stringify(nextOccasions), status ?? '', now(), id,
            );
            updated++;
          }
        });
        return { updated, skipped };
      },
    );

    // Stores and imports -----------------------------------------------------
    interface StoreBody {
      name_ar: string; name_en: string; website?: string | null; affiliate_template?: string | null;
      feed_url?: string | null; active: boolean;
    }
    const storeSchema = {
      type: 'object',
      required: ['name_ar', 'name_en', 'active'],
      additionalProperties: false,
      properties: {
        name_ar: { type: 'string', minLength: 1, maxLength: 100 },
        name_en: { type: 'string', minLength: 1, maxLength: 100 },
        website: { type: ['string', 'null'], maxLength: 500 },
        affiliate_template: { type: ['string', 'null'], maxLength: 1000 },
        feed_url: { type: ['string', 'null'], maxLength: 1000 },
        active: { type: 'boolean' },
      },
    };
    const checkStore = (body: StoreBody) => {
      if (body.feed_url && !body.feed_url.startsWith('https://')) throw new ApiError(400, 'invalid_feed_url');
      if (body.affiliate_template && !/\{(encoded_)?url\}/.test(body.affiliate_template)) {
        throw new ApiError(400, 'invalid_affiliate_template');
      }
    };

    admin.get('/admin/api/stores', async () => ({
      stores: db.all(
        `SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id) AS products,
                (SELECT COUNT(*) FROM clicks c WHERE c.store_id = s.id) AS clicks
         FROM stores s ORDER BY s.created_at DESC`,
      ),
    }));

    admin.post<{ Body: StoreBody }>('/admin/api/stores', { schema: { body: storeSchema } }, async (request, reply) => {
      const { body } = request;
      checkStore(body);
      const id = randomUUID();
      db.run(
        `INSERT INTO stores (id, name_ar, name_en, website, affiliate_template, feed_url, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        id, body.name_ar, body.name_en, body.website ?? null, body.affiliate_template ?? null, body.feed_url ?? null,
        body.active ? 1 : 0, now(),
      );
      reply.code(201);
      return { id };
    });

    admin.put<{ Params: { id: string }; Body: StoreBody }>('/admin/api/stores/:id', { schema: { body: storeSchema } }, async (request) => {
      const { body } = request;
      checkStore(body);
      db.run(
        'UPDATE stores SET name_ar = ?, name_en = ?, website = ?, affiliate_template = ?, feed_url = ?, active = ? WHERE id = ?',
        body.name_ar, body.name_en, body.website ?? null, body.affiliate_template ?? null, body.feed_url ?? null,
        body.active ? 1 : 0, request.params.id,
      );
      return { ok: true };
    });

    admin.post<{ Params: { id: string } }>('/admin/api/stores/:id/sync', async (request) =>
      syncStoreFeed(ctx, request.params.id),
    );

    admin.post('/admin/api/import', async (request) => {
      const file = await request.file({ limits: { fileSize: 20 * 1024 * 1024, files: 1 } });
      if (!file) throw new ApiError(400, 'file_required');
      const fields = file.fields as Record<string, { value?: string } | undefined>;
      const csv = (await file.toBuffer()).toString('utf8');
      return importProducts(ctx, fields.storeId?.value ?? '', csv, file.filename, {
        hideMissing: fields.hideMissing?.value === 'true',
      });
    });

    admin.get('/admin/api/import-runs', async () => ({
      runs: db.all<{ errors: string }>(
        `SELECT r.*, s.name_ar AS store_ar, s.name_en AS store_en
         FROM import_runs r JOIN stores s ON s.id = r.store_id ORDER BY r.created_at DESC LIMIT 20`,
      ).map((row) => ({ ...row, errors: JSON.parse(row.errors) })),
    }));

    // Occasions --------------------------------------------------------------
    interface OccasionBody { name_ar: string; name_en: string; sort: number; active: boolean }
    const occasionSchema = {
      type: 'object',
      required: ['name_ar', 'name_en', 'sort', 'active'],
      properties: {
        id: { type: 'string', pattern: '^[a-z0-9_]{2,30}$' },
        name_ar: { type: 'string', minLength: 1, maxLength: 60 },
        name_en: { type: 'string', minLength: 1, maxLength: 60 },
        sort: { type: 'integer' },
        active: { type: 'boolean' },
      },
    };

    admin.get('/admin/api/occasions', async () => ({ occasions: db.all('SELECT * FROM occasions ORDER BY sort') }));

    admin.post<{ Body: OccasionBody & { id: string } }>(
      '/admin/api/occasions',
      { schema: { body: { ...occasionSchema, required: ['id', ...occasionSchema.required] } } },
      async (request, reply) => {
        const { id, name_ar, name_en, sort, active } = request.body;
        if (db.get('SELECT id FROM occasions WHERE id = ?', id)) throw new ApiError(409, 'occasion_exists');
        db.run('INSERT INTO occasions (id, name_ar, name_en, sort, active) VALUES (?, ?, ?, ?, ?)', id, name_ar, name_en, sort, active ? 1 : 0);
        reply.code(201);
        return { id };
      },
    );

    admin.put<{ Params: { id: string }; Body: OccasionBody }>(
      '/admin/api/occasions/:id',
      { schema: { body: occasionSchema } },
      async (request) => {
        const { name_ar, name_en, sort, active } = request.body;
        db.run('UPDATE occasions SET name_ar = ?, name_en = ?, sort = ?, active = ? WHERE id = ?', name_ar, name_en, sort, active ? 1 : 0, request.params.id);
        return { ok: true };
      },
    );

    // Pricing ----------------------------------------------------------------
    admin.get('/admin/api/packs', async () => {
      const currencies = currencyMap(db);
      const prices = db.all<{ pack_id: string; currency: string; amount_minor: number }>('SELECT * FROM pack_prices');
      return {
        packs: db.all<{ id: string }>('SELECT * FROM credit_packs ORDER BY sort').map((pack) => ({
          ...pack,
          prices: Object.fromEntries(
            prices
              .filter((price) => price.pack_id === pack.id)
              .map((price) => [price.currency, fromMinor(price.amount_minor, currencies.get(price.currency)?.decimals ?? 2)]),
          ),
        })),
      };
    });

    admin.put<{
      Params: { id: string };
      Body: { name_ar: string; name_en: string; credits: number; active: boolean; store_product_id?: string | null; prices: Record<string, number> };
    }>(
      '/admin/api/packs/:id',
      {
        schema: {
          body: {
            type: 'object',
            required: ['name_ar', 'name_en', 'credits', 'active', 'prices'],
            properties: {
              name_ar: { type: 'string', minLength: 1 },
              name_en: { type: 'string', minLength: 1 },
              credits: { type: 'integer', minimum: 1 },
              active: { type: 'boolean' },
              store_product_id: { type: ['string', 'null'] },
              prices: { type: 'object', additionalProperties: { type: 'number', exclusiveMinimum: 0 } },
            },
          },
        },
      },
      async (request) => {
        const { body } = request;
        const currencies = currencyMap(db);
        db.tx(() => {
          const result = db.run(
            'UPDATE credit_packs SET name_ar = ?, name_en = ?, credits = ?, active = ?, store_product_id = ? WHERE id = ?',
            body.name_ar, body.name_en, body.credits, body.active ? 1 : 0, body.store_product_id ?? null, request.params.id,
          );
          if (result.changes === 0) throw new ApiError(404, 'pack_not_found');
          for (const [code, amount] of Object.entries(body.prices)) {
            const currency = currencies.get(code);
            if (!currency) throw new ApiError(400, 'invalid_currency');
            db.run(
              `INSERT INTO pack_prices (pack_id, currency, amount_minor) VALUES (?, ?, ?)
               ON CONFLICT (pack_id, currency) DO UPDATE SET amount_minor = excluded.amount_minor`,
              request.params.id, code, toMinor(amount, currency.decimals),
            );
          }
        });
        return { ok: true };
      },
    );

    admin.get('/admin/api/currencies', async () => ({ currencies: db.all('SELECT * FROM currencies ORDER BY code') }));

    admin.put<{ Params: { code: string }; Body: { usd_rate: number; active: boolean } }>(
      '/admin/api/currencies/:code',
      {
        schema: {
          body: {
            type: 'object',
            required: ['usd_rate', 'active'],
            properties: { usd_rate: { type: 'number', exclusiveMinimum: 0 }, active: { type: 'boolean' } },
          },
        },
      },
      async (request) => {
        db.run(
          'UPDATE currencies SET usd_rate = ?, active = ?, updated_at = ? WHERE code = ?',
          request.body.usd_rate, request.body.active ? 1 : 0, now(), request.params.code,
        );
        return { ok: true };
      },
    );

    // Customers and payments -------------------------------------------------
    // Body measurements are deliberately not exposed here: staff do not need them.
    admin.get<{ Querystring: { q?: string; page?: string } }>('/admin/api/users', async (request) => {
      const page = Math.max(1, Number(request.query.page) || 1);
      const q = `%${request.query.q ?? ''}%`;
      const total = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users WHERE email LIKE ?', q)!.n;
      const users = db.all(
        `SELECT u.id, u.email, u.name, u.language, u.currency, u.created_at,
                COALESCE((SELECT SUM(delta) FROM credit_ledger c WHERE c.user_id = u.id), 0) AS credits,
                (SELECT COUNT(*) FROM looks l WHERE l.user_id = u.id) AS looks
         FROM users u WHERE u.email LIKE ? ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        q, PAGE_SIZE, (page - 1) * PAGE_SIZE,
      );
      return { total, page, pageSize: PAGE_SIZE, users };
    });

    admin.post<{ Params: { id: string }; Body: { delta: number } }>(
      '/admin/api/users/:id/credits',
      {
        schema: {
          body: { type: 'object', required: ['delta'], properties: { delta: { type: 'integer', minimum: -1000, maximum: 1000 } } },
        },
      },
      async (request) => {
        if (!db.get('SELECT id FROM users WHERE id = ?', request.params.id)) throw new ApiError(404, 'user_not_found');
        addCredits(db, request.params.id, request.body.delta, 'admin', randomUUID());
        return { ok: true };
      },
    );

    admin.get<{ Querystring: { status?: string; page?: string } }>('/admin/api/payments', async (request) => {
      const page = Math.max(1, Number(request.query.page) || 1);
      const status = request.query.status;
      const clause = status ? 'WHERE p.status = ?' : '';
      const params = status ? [status] : [];
      const currencies = currencyMap(db);
      const total = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM payments p ${clause}`, ...params)!.n;
      const rows = db.all<{ amount_minor: number; currency: string }>(
        `SELECT p.id, p.status, p.provider, p.provider_ref, p.provider_status, p.amount_minor, p.currency, p.credits,
                p.created_at, p.paid_at, p.is_sandbox, u.email
         FROM payments p LEFT JOIN users u ON u.id = p.user_id ${clause}
         ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
        ...params, PAGE_SIZE, (page - 1) * PAGE_SIZE,
      );
      return {
        total,
        page,
        pageSize: PAGE_SIZE,
        payments: rows.map((row) => ({
          ...row,
          amount: fromMinor(row.amount_minor, currencies.get(row.currency)?.decimals ?? 2),
        })),
      };
    });

    // Settings ---------------------------------------------------------------
    admin.get('/admin/api/settings', async () => ({
      free_credits: Number(getSetting(db, 'free_credits', '0')),
      payment_provider: config.payment.provider,
      store_billing: Boolean(config.revenueCat.secretKey),
    }));

    admin.put<{ Body: { free_credits: number } }>(
      '/admin/api/settings',
      {
        schema: {
          body: { type: 'object', required: ['free_credits'], properties: { free_credits: { type: 'integer', minimum: 0, maximum: 100 } } },
        },
      },
      async (request) => {
        db.run(
          `INSERT INTO settings (key, value) VALUES ('free_credits', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
          String(request.body.free_credits),
        );
        return { ok: true };
      },
    );

    admin.post('/admin/api/demo/clear', async () => clearDemoCatalog(db));
  });
}
