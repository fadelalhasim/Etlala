import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { now, type Db } from '../db/index.ts';
import { currencyMap } from '../lib/money.ts';
import { isOpen, publicShop, shopById, shopBySlug, today, type ShopRow } from '../services/shops.ts';

export const KINDS = ['wedding', 'engagement', 'henna', 'evening', 'suit', 'kids'] as const;
const MAX_FRAMES = 72;
const MAX_FRAME_BYTES = 2 * 1024 * 1024;
export const MAX_RENT_DAYS = 30;

interface ItemRow {
  id: string;
  shop_id: string;
  kind: string;
  name: string;
  about: string | null;
  sizes: string | null;
  rent: number | null;
  sale: number | null;
  deposit: number | null;
  frames: number;
  version: number;
  visible: number;
  sort: number;
  created_at: string;
}

interface ReservationBody {
  itemId: string;
  kind: 'rent' | 'buy' | 'fitting';
  name: string;
  phone: string;
  from?: string;
  to?: string;
  size?: string;
  note?: string;
}

interface ItemBody {
  kind: string;
  name: string;
  about?: string | null;
  sizes?: string | null;
  rent?: number | null;
  sale?: number | null;
  deposit?: number | null;
  visible?: boolean;
}

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Confirmed rentals that hold this item on any day from `from` to `to`. */
function clash(db: Db, itemId: string, from: string, to: string, except = '') {
  return db.get(
    `SELECT 1 FROM reservations WHERE item_id = ? AND kind = 'rent' AND status = 'confirmed'
     AND from_date <= ? AND to_date >= ? AND id != ?`,
    itemId, to, from, except,
  );
}

/** Days already held, so the website can grey them out. Names and phones never leave the server. */
function heldDays(db: Db, itemId: string) {
  return db.all<{ from: string; to: string }>(
    `SELECT from_date AS "from", to_date AS "to" FROM reservations
     WHERE item_id = ? AND kind = 'rent' AND status = 'confirmed' AND to_date >= ? ORDER BY from_date`,
    itemId, today(),
  );
}

export const framePath = (mediaDir: string, item: { id: string; version: number }, index: number) =>
  join(mediaDir, item.id, String(item.version), `${index}.jpg`);

/** Tells the shop about a new request. A mail problem is logged and never reaches the customer. */
function tellShop(ctx: AppContext, log: FastifyBaseLogger, shop: ShopRow, item: { name: string }, body: ReservationBody) {
  const { config, mailer } = ctx;
  if (!shop.email) return;
  const what = { rent: 'حجز للإيجار', buy: 'طلب شراء', fitting: 'موعد قياس' }[body.kind];
  const lines = [
    `الاسم: ${body.name.trim()}`,
    `الهاتف: ${body.phone.trim()}`,
    `القطعة: ${item.name}`,
    body.from && (body.kind === 'rent' ? `من ${body.from} إلى ${body.to}` : `التاريخ: ${body.from}`),
    body.size && `المقاس: ${body.size}`,
    '',
    `التفاصيل في لوحة التحكم: ${config.publicUrl}/admin/`,
  ];
  mailer({
    to: shop.email,
    subject: `${what}: ${item.name}`,
    text: lines.filter((line) => typeof line === 'string').join('\n'),
  }).catch((error) => log.error(error, 'The request was saved but its email was not sent'));
}

const DATE = { type: 'string', format: 'date' };

/** Public side: each shop's own page. */
export function rentalRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;
  const findShop = (slug: string) => {
    const shop = shopBySlug(db, slug);
    if (!shop) throw new ApiError(404, 'shop_not_found');
    return shop;
  };

  app.get<{ Params: { slug: string } }>('/v1/shops/:slug', async (request) => publicShop(db, findShop(request.params.slug)));

  app.get<{ Params: { slug: string } }>('/v1/shops/:slug/items', async (request) => {
    const shop = findShop(request.params.slug);
    // A paused shop shows nothing, so customers are not left booking a closed shop.
    if (!isOpen(shop)) return { items: [] };
    const rows = db.all<ItemRow>('SELECT * FROM items WHERE shop_id = ? AND visible = 1 AND frames > 0 ORDER BY sort, created_at DESC', shop.id);
    return {
      items: rows.map((row) => ({
        id: row.id, kind: row.kind, name: row.name, about: row.about, sizes: row.sizes,
        rent: row.rent, sale: row.sale, deposit: row.deposit,
        frames: row.frames, media: `/media/${row.id}/${row.version}/`,
        held: heldDays(db, row.id),
      })),
    };
  });

  app.post<{ Body: ReservationBody }>(
    '/v1/reservations',
    {
      config: { rateLimit: { max: Math.min(5, ctx.config.authRateLimit), timeWindow: '1 minute' } },
      schema: {
        body: {
          type: 'object',
          required: ['itemId', 'kind', 'name', 'phone'],
          additionalProperties: false,
          properties: {
            itemId: { type: 'string', maxLength: 40 },
            kind: { enum: ['rent', 'buy', 'fitting'] },
            name: { type: 'string', pattern: '\\S', maxLength: 80 },
            phone: { type: 'string', pattern: '^\\+?[0-9 ()-]{7,20}$' },
            from: DATE,
            to: DATE,
            size: { type: 'string', maxLength: 20 },
            note: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (request, reply) => {
      const { body } = request;
      const item = db.get<{ name: string; shop_id: string }>('SELECT name, shop_id FROM items WHERE id = ? AND visible = 1 AND frames > 0', body.itemId);
      const shop = item && shopById(db, item.shop_id);
      if (!item || !shop) throw new ApiError(404, 'item_not_found');
      if (!isOpen(shop)) throw new ApiError(403, 'shop_closed');
      let { from, to } = body;
      if (body.kind === 'rent') {
        if (!from || !to || to < from || from < today() || to > addDays(from, MAX_RENT_DAYS)) throw new ApiError(400, 'invalid_dates');
        if (clash(db, body.itemId, from, to)) throw new ApiError(409, 'dates_taken');
      } else {
        to = undefined;
        if (body.kind === 'buy') from = undefined;
        if (from && from < today()) throw new ApiError(400, 'invalid_dates');
      }
      db.run(
        `INSERT INTO reservations (id, item_id, kind, name, phone, from_date, to_date, size, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(), body.itemId, body.kind, body.name.trim(), body.phone.trim(), from ?? null, to ?? null,
        body.size?.trim() || null, body.note?.trim() || null, now(),
      );
      tellShop(ctx, request.log, shop, item, { ...body, from, to });
      reply.code(201);
      return { ok: true };
    },
  );
}

/** The shop whose stock this request works on: the staff member's own, or the one the owner picked. */
function shopOf(request: FastifyRequest) {
  if (!request.shopId) throw new ApiError(400, 'no_shop');
  return request.shopId;
}

/** Staff side, always inside one shop. Registered inside the guarded admin scope. */
export function rentalAdminRoutes(admin: FastifyInstance, ctx: AppContext) {
  const { db, config } = ctx;
  /** Whole amounts in the shop's currency. Nothing or zero means no price. */
  const MONEY = { type: ['integer', 'null'], minimum: 0, maximum: 10_000_000 };
  const price = (amount: number | null | undefined) => amount || null;
  const text = (value: string | null | undefined) => value?.trim() || null;
  const itemSchema = {
    type: 'object',
    required: ['kind', 'name'],
    additionalProperties: false,
    properties: {
      kind: { enum: KINDS },
      name: { type: 'string', pattern: '\\S', maxLength: 80 },
      about: { type: ['string', 'null'], maxLength: 600 },
      sizes: { type: ['string', 'null'], maxLength: 80 },
      rent: MONEY,
      sale: MONEY,
      deposit: MONEY,
      visible: { type: 'boolean' },
    },
  };
  const ownItem = (request: FastifyRequest, id: string) => {
    const item = db.get<{ id: string; version: number }>('SELECT id, version FROM items WHERE id = ? AND shop_id = ?', id, shopOf(request));
    if (!item) throw new ApiError(404, 'item_not_found');
    return item;
  };
  const ownReservation = (request: FastifyRequest, id: string) => {
    const row = db.get<{ id: string; item_id: string; kind: string; from_date: string | null; to_date: string | null }>(
      'SELECT r.* FROM reservations r JOIN items i ON i.id = r.item_id WHERE r.id = ? AND i.shop_id = ?', id, shopOf(request),
    );
    if (!row) throw new ApiError(404, 'reservation_not_found');
    return row;
  };

  admin.get('/admin/api/items', async (request) => ({
    items: db.all<ItemRow>('SELECT * FROM items WHERE shop_id = ? ORDER BY sort, created_at DESC', shopOf(request))
      .map((row) => ({ ...row, media: `/media/${row.id}/${row.version}/` })),
  }));

  admin.post<{ Body: ItemBody }>('/admin/api/items', { schema: { body: itemSchema } }, async (request, reply) => {
    const { body } = request;
    // Short, so shared links stay tidy.
    const id = randomBytes(5).toString('hex');
    db.run(
      `INSERT INTO items (id, shop_id, kind, name, about, sizes, rent, sale, deposit, visible, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, shopOf(request), body.kind, body.name.trim(), text(body.about), text(body.sizes), price(body.rent), price(body.sale), price(body.deposit),
      body.visible === false ? 0 : 1, now(),
    );
    reply.code(201);
    return { id };
  });

  admin.put<{ Params: { id: string }; Body: ItemBody }>('/admin/api/items/:id', { schema: { body: itemSchema } }, async (request) => {
    const { body } = request;
    const item = ownItem(request, request.params.id);
    db.run(
      `UPDATE items SET kind = ?, name = ?, about = ?, sizes = ?, rent = ?, sale = ?, deposit = ?, visible = ? WHERE id = ?`,
      body.kind, body.name.trim(), text(body.about), text(body.sizes), price(body.rent), price(body.sale), price(body.deposit),
      body.visible === false ? 0 : 1, item.id,
    );
    return { ok: true };
  });

  admin.delete<{ Params: { id: string } }>('/admin/api/items/:id', async (request) => {
    const item = ownItem(request, request.params.id);
    db.run('DELETE FROM items WHERE id = ?', item.id);
    rmSync(join(config.mediaDir, item.id), { recursive: true, force: true });
    return { ok: true };
  });

  /** Replaces the pictures around an item. They arrive in order, as JPEG files. */
  admin.post<{ Params: { id: string } }>('/admin/api/items/:id/frames', async (request) => {
    const item = ownItem(request, request.params.id);
    const next = { id: item.id, version: item.version + 1 };
    const folder = join(config.mediaDir, item.id, String(next.version));
    const staging = `${folder}.part`;
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(staging, { recursive: true });
    let count = 0;
    try {
      for await (const part of request.files({ limits: { files: MAX_FRAMES, fileSize: MAX_FRAME_BYTES } })) {
        const data = await part.toBuffer();
        if (part.file.truncated) throw new ApiError(413, 'frame_too_large');
        if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new ApiError(400, 'not_a_jpeg');
        writeFileSync(join(staging, `${count}.jpg`), data);
        count += 1;
      }
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      if ((error as { code?: string }).code === 'FST_FILES_LIMIT') throw new ApiError(413, 'too_many_frames');
      if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw new ApiError(413, 'frame_too_large');
      throw error;
    }
    if (count === 0) {
      rmSync(staging, { recursive: true, force: true });
      throw new ApiError(400, 'no_frames');
    }
    renameSync(staging, folder);
    db.run('UPDATE items SET frames = ?, version = ? WHERE id = ?', count, next.version, item.id);
    rmSync(join(config.mediaDir, item.id, String(item.version)), { recursive: true, force: true });
    return { frames: count, media: `/media/${item.id}/${next.version}/` };
  });

  admin.get('/admin/api/reservations', async (request) => ({
    reservations: db.all(
      `SELECT r.*, i.name AS item_name FROM reservations r JOIN items i ON i.id = r.item_id WHERE i.shop_id = ?
       ORDER BY r.status = 'new' DESC, r.created_at DESC LIMIT 300`,
      shopOf(request),
    ),
  }));

  admin.get('/admin/api/reservations/new', async (request) =>
    db.get(`SELECT COUNT(*) AS count FROM reservations r JOIN items i ON i.id = r.item_id WHERE i.shop_id = ? AND r.status = 'new'`, shopOf(request)),
  );

  admin.put<{ Params: { id: string }; Body: { status: string } }>(
    '/admin/api/reservations/:id',
    { schema: { body: { type: 'object', required: ['status'], properties: { status: { enum: ['new', 'contacted', 'confirmed', 'done', 'cancelled'] } } } } },
    async (request) => {
      const row = ownReservation(request, request.params.id);
      if (request.body.status === 'confirmed' && row.kind === 'rent' && clash(db, row.item_id, row.from_date!, row.to_date!, row.id)) {
        throw new ApiError(409, 'dates_taken');
      }
      db.run('UPDATE reservations SET status = ? WHERE id = ?', request.body.status, row.id);
      return { ok: true };
    },
  );

  admin.delete<{ Params: { id: string } }>('/admin/api/reservations/:id', async (request) => {
    db.run('DELETE FROM reservations WHERE id = ?', ownReservation(request, request.params.id).id);
    return { ok: true };
  });

  admin.get('/admin/api/shop', async (request) => {
    const shop = shopById(db, shopOf(request))!;
    return {
      ...publicShop(db, shop), email: shop.email, paidUntil: shop.paid_until, active: shop.active === 1,
      currencies: db.all('SELECT code, name_ar, name_en, symbol_ar FROM currencies WHERE active = 1 ORDER BY code'),
    };
  });

  admin.put<{ Body: { name: string; whatsapp: string; address: string; email: string; currency: string; rentDays: number } }>(
    '/admin/api/shop',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name', 'whatsapp', 'address', 'currency', 'rentDays'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', pattern: '\\S', maxLength: 60 },
            whatsapp: { type: 'string', pattern: '^(\\+?[0-9 ()-]{7,20})?$' },
            address: { type: 'string', maxLength: 200 },
            email: { anyOf: [{ type: 'string', format: 'email', maxLength: 120 }, { const: '' }] },
            currency: { type: 'string', maxLength: 3 },
            rentDays: { type: 'integer', minimum: 1, maximum: MAX_RENT_DAYS },
          },
        },
      },
    },
    async (request) => {
      const { body } = request;
      if (!currencyMap(db).has(body.currency)) throw new ApiError(400, 'invalid_currency');
      db.run(
        'UPDATE shops SET name = ?, whatsapp = ?, address = ?, email = ?, currency = ?, rent_days = ? WHERE id = ?',
        body.name.trim(), body.whatsapp.trim(), body.address.trim(), (body.email ?? '').trim(), body.currency, body.rentDays, shopOf(request),
      );
      return { ok: true };
    },
  );
}
