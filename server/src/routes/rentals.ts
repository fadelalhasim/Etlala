import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { now, type Db } from '../db/index.ts';
import { currencyMap } from '../lib/money.ts';
import { COLOR, FONTS, categoriesOf, contrastWithWhite, isOpen, publicShop, shopById, shopBySlug, today, type ShopRow } from '../services/shops.ts';

const MAX_FRAMES = 72;
const MAX_FRAME_BYTES = 2 * 1024 * 1024;
export const MAX_RENT_DAYS = 30;

interface ItemRow {
  id: string;
  shop_id: string;
  category: string;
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
  quantity?: number;
  note?: string;
}

interface ItemBody {
  category: string;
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
const MAX_LOGO_BYTES = 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface ShopBody {
  name: string;
  whatsapp: string;
  address: string;
  email?: string;
  currency: string;
  rentDays: number;
  color: string;
  font: (typeof FONTS)[number];
  tagline: string;
  categories: string[];
  modes: { rent: boolean; sell: boolean; fit: boolean };
  optionsLabel: string;
}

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
        id: row.id, category: row.category, name: row.name, about: row.about, sizes: row.sizes,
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
            quantity: { type: 'integer', minimum: 1, maximum: 20 },
            note: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (request, reply) => {
      const { body } = request;
      const item = db.get<{ name: string; shop_id: string; rent: number | null }>('SELECT name, shop_id, rent FROM items WHERE id = ? AND visible = 1 AND frames > 0', body.itemId);
      const shop = item && shopById(db, item.shop_id);
      if (!item || !shop) throw new ApiError(404, 'item_not_found');
      if (!isOpen(shop)) throw new ApiError(403, 'shop_closed');
      // Each shop takes only the kinds of request it offers.
      const offered = { rent: shop.can_rent === 1 && !!item.rent, buy: shop.can_sell === 1, fitting: shop.can_fit === 1 }[body.kind];
      if (!offered) throw new ApiError(400, 'not_offered');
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
        `INSERT INTO reservations (id, item_id, kind, name, phone, from_date, to_date, size, quantity, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        randomUUID(), body.itemId, body.kind, body.name.trim(), body.phone.trim(), from ?? null, to ?? null,
        body.size?.trim() || null, body.kind === 'buy' ? body.quantity ?? 1 : 1, body.note?.trim() || null, now(),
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
    required: ['category', 'name'],
    additionalProperties: false,
    properties: {
      category: { type: 'string', pattern: '\\S', maxLength: 30 },
      name: { type: 'string', pattern: '\\S', maxLength: 80 },
      about: { type: ['string', 'null'], maxLength: 600 },
      sizes: { type: ['string', 'null'], maxLength: 80 },
      rent: MONEY,
      sale: MONEY,
      deposit: MONEY,
      visible: { type: 'boolean' },
    },
  };
  /** A piece goes in one of its shop's own categories. */
  const checkCategory = (request: FastifyRequest, category: string) => {
    if (!categoriesOf(shopById(db, shopOf(request))!).includes(category)) throw new ApiError(400, 'invalid_category');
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
    checkCategory(request, body.category);
    // Short, so shared links stay tidy.
    const id = randomBytes(5).toString('hex');
    db.run(
      `INSERT INTO items (id, shop_id, category, name, about, sizes, rent, sale, deposit, visible, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, shopOf(request), body.category, body.name.trim(), text(body.about), text(body.sizes), price(body.rent), price(body.sale), price(body.deposit),
      body.visible === false ? 0 : 1, now(),
    );
    reply.code(201);
    return { id };
  });

  admin.put<{ Params: { id: string }; Body: ItemBody }>('/admin/api/items/:id', { schema: { body: itemSchema } }, async (request) => {
    const { body } = request;
    const item = ownItem(request, request.params.id);
    checkCategory(request, body.category);
    db.run(
      `UPDATE items SET category = ?, name = ?, about = ?, sizes = ?, rent = ?, sale = ?, deposit = ?, visible = ? WHERE id = ?`,
      body.category, body.name.trim(), text(body.about), text(body.sizes), price(body.rent), price(body.sale), price(body.deposit),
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

  admin.put<{ Body: ShopBody }>(
    '/admin/api/shop',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name', 'whatsapp', 'address', 'currency', 'rentDays', 'color', 'font', 'tagline', 'categories', 'modes', 'optionsLabel'],
          additionalProperties: false,
          properties: {
            name: { type: 'string', pattern: '\\S', maxLength: 60 },
            whatsapp: { type: 'string', pattern: '^(\\+?[0-9 ()-]{7,20})?$' },
            address: { type: 'string', maxLength: 200 },
            email: { anyOf: [{ type: 'string', format: 'email', maxLength: 120 }, { const: '' }] },
            currency: { type: 'string', maxLength: 3 },
            rentDays: { type: 'integer', minimum: 1, maximum: MAX_RENT_DAYS },
            color: { type: 'string', pattern: COLOR },
            font: { enum: FONTS },
            tagline: { type: 'string', maxLength: 80 },
            categories: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string', pattern: '\\S', maxLength: 30 } },
            modes: {
              type: 'object', required: ['rent', 'sell', 'fit'], additionalProperties: false,
              properties: { rent: { type: 'boolean' }, sell: { type: 'boolean' }, fit: { type: 'boolean' } },
            },
            optionsLabel: { type: 'string', pattern: '\\S', maxLength: 30 },
          },
        },
      },
    },
    async (request) => {
      const { body } = request;
      const id = shopOf(request);
      if (!currencyMap(db).has(body.currency)) throw new ApiError(400, 'invalid_currency');
      // White writing sits on the shop's color, and the color is used for writing on a light page.
      if (contrastWithWhite(body.color) < 4.5) throw new ApiError(400, 'color_too_light');
      if (!body.modes.rent && !body.modes.sell && !body.modes.fit) throw new ApiError(400, 'no_modes');
      const categories = [...new Set(body.categories.map((name) => name.trim()).filter(Boolean))];
      // A category still holding pieces cannot disappear, or they would vanish from the website.
      const used = db.all<{ category: string }>('SELECT DISTINCT category FROM items WHERE shop_id = ?', id);
      const missing = used.map((row) => row.category).filter((name) => !categories.includes(name));
      if (missing.length) throw new ApiError(409, 'category_in_use', { categories: missing });
      db.run(
        `UPDATE shops SET name = ?, whatsapp = ?, address = ?, email = ?, currency = ?, rent_days = ?, color = ?, font = ?, tagline = ?,
         categories = ?, can_rent = ?, can_sell = ?, can_fit = ?, options_label = ? WHERE id = ?`,
        body.name.trim(), body.whatsapp.trim(), body.address.trim(), (body.email ?? '').trim(), body.currency, body.rentDays,
        body.color.toLowerCase(), body.font, body.tagline.trim(), JSON.stringify(categories),
        body.modes.rent ? 1 : 0, body.modes.sell ? 1 : 0, body.modes.fit ? 1 : 0, body.optionsLabel.trim(), id,
      );
      return { ok: true };
    },
  );

  /** The shop's logo, as a PNG the admin panel has already sized down. */
  admin.post('/admin/api/shop/logo', async (request) => {
    const shop = shopById(db, shopOf(request))!;
    const file = await request.file({ limits: { files: 1, fileSize: MAX_LOGO_BYTES } });
    if (!file) throw new ApiError(400, 'no_logo');
    const data = await file.toBuffer().catch(() => {
      throw new ApiError(413, 'logo_too_large');
    });
    if (file.file.truncated) throw new ApiError(413, 'logo_too_large');
    if (!data.subarray(0, 8).equals(PNG)) throw new ApiError(400, 'not_a_png');
    const folder = join(config.mediaDir, `shop-${shop.id}`);
    mkdirSync(folder, { recursive: true });
    // A new name each time, so phones and chat apps never show the old one.
    const name = `logo-${Date.now().toString(36)}.png`;
    writeFileSync(join(folder, name), data);
    if (shop.logo) rmSync(join(folder, shop.logo), { force: true });
    db.run('UPDATE shops SET logo = ? WHERE id = ?', name, shop.id);
    return { logo: `/media/shop-${shop.id}/${name}` };
  });

  admin.delete('/admin/api/shop/logo', async (request) => {
    const shop = shopById(db, shopOf(request))!;
    if (shop.logo) rmSync(join(config.mediaDir, `shop-${shop.id}`, shop.logo), { force: true });
    db.run(`UPDATE shops SET logo = '' WHERE id = ?`, shop.id);
    return { ok: true };
  });
}
