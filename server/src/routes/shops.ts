import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { ApiError, type AppContext } from '../context.ts';
import { now, type Db } from '../db/index.ts';
import { hashPassword } from '../lib/security.ts';
import { KINDS, SLUG, shopById, validSlug, type ShopKind, type ShopRow } from '../services/shops.ts';

/** Gives a shop a staff account, or a new password for its existing one (ending their sessions). */
async function setStaff(db: Db, shopId: string, email: string, password: string) {
  const taken = db.get<{ shop_id: string | null }>('SELECT shop_id FROM admins WHERE email = ?', email);
  if (taken && taken.shop_id !== shopId) throw new ApiError(409, 'email_taken');
  const hash = await hashPassword(password);
  db.run(
    `INSERT INTO admins (id, email, password_hash, shop_id, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash, token_version = token_version + 1`,
    randomUUID(), email, hash, shopId, now(),
  );
}

const EMAIL = { type: 'string', format: 'email', maxLength: 120 };
const PASSWORD = { type: 'string', minLength: 10, maxLength: 200 };
const PAID = { type: ['string', 'null'], format: 'date' };

/** The platform owner's pages: every shop, its account and its subscription. */
export function shopOwnerRoutes(admin: FastifyInstance, ctx: AppContext) {
  const { db } = ctx;
  admin.addHook('preHandler', async (request) => {
    if (!request.isOwner) throw new ApiError(403, 'owner_only');
  });

  admin.get('/admin/api/shops', async () => ({
    shops: db.all<ShopRow & { items: number; waiting: number; staff: string | null }>(
      `SELECT s.*,
        (SELECT COUNT(*) FROM items i WHERE i.shop_id = s.id) AS items,
        (SELECT COUNT(*) FROM reservations r JOIN items i ON i.id = r.item_id WHERE i.shop_id = s.id AND r.status = 'new') AS waiting,
        (SELECT GROUP_CONCAT(email, ', ') FROM admins a WHERE a.shop_id = s.id) AS staff
       FROM shops s ORDER BY s.created_at DESC`,
    ),
  }));

  admin.post<{ Body: { name: string; slug: string; kind?: ShopKind; email: string; password: string; paidUntil?: string | null } }>(
    '/admin/api/shops',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name', 'slug', 'email', 'password'],
          additionalProperties: false,
          properties: { name: { type: 'string', pattern: '\\S', maxLength: 60 }, slug: { type: 'string', pattern: SLUG }, kind: { enum: Object.keys(KINDS) }, email: EMAIL, password: PASSWORD, paidUntil: PAID },
        },
      },
    },
    async (request, reply) => {
      const { body } = request;
      const slug = body.slug.toLowerCase();
      if (!validSlug(slug)) throw new ApiError(400, 'invalid_slug');
      if (db.get('SELECT 1 FROM shops WHERE slug = ?', slug)) throw new ApiError(409, 'slug_taken');
      if (db.get('SELECT 1 FROM admins WHERE email = ?', body.email)) throw new ApiError(409, 'email_taken');
      const id = randomBytes(6).toString('hex');
      const kind = body.kind ?? 'rental';
      const start = KINDS[kind];
      db.run(
        `INSERT INTO shops (id, slug, name, kind, categories, can_rent, can_sell, can_fit, options_label, paid_until, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id, slug, body.name.trim(), kind, JSON.stringify(start.categories), start.rent ? 1 : 0, start.sell ? 1 : 0, start.fit ? 1 : 0,
        start.options, body.paidUntil ?? null, now(),
      );
      try {
        await setStaff(db, id, body.email, body.password);
      } catch (error) {
        db.run('DELETE FROM shops WHERE id = ?', id);
        throw error;
      }
      reply.code(201);
      return { id, slug };
    },
  );

  admin.put<{ Params: { id: string }; Body: { name: string; slug: string; active: boolean; paidUntil: string | null } }>(
    '/admin/api/shops/:id',
    {
      schema: {
        body: {
          type: 'object',
          required: ['name', 'slug', 'active', 'paidUntil'],
          additionalProperties: false,
          properties: { name: { type: 'string', pattern: '\\S', maxLength: 60 }, slug: { type: 'string', pattern: SLUG }, active: { type: 'boolean' }, paidUntil: PAID },
        },
      },
    },
    async (request) => {
      const { body } = request;
      const shop = shopById(db, request.params.id);
      if (!shop) throw new ApiError(404, 'shop_not_found');
      const slug = body.slug.toLowerCase();
      if (!validSlug(slug)) throw new ApiError(400, 'invalid_slug');
      if (db.get('SELECT 1 FROM shops WHERE slug = ? AND id != ?', slug, shop.id)) throw new ApiError(409, 'slug_taken');
      db.run('UPDATE shops SET name = ?, slug = ?, active = ?, paid_until = ? WHERE id = ?', body.name.trim(), slug, body.active ? 1 : 0, body.paidUntil, shop.id);
      return { ok: true };
    },
  );

  admin.post<{ Params: { id: string }; Body: { email: string; password: string } }>(
    '/admin/api/shops/:id/staff',
    { schema: { body: { type: 'object', required: ['email', 'password'], additionalProperties: false, properties: { email: EMAIL, password: PASSWORD } } } },
    async (request) => {
      if (!shopById(db, request.params.id)) throw new ApiError(404, 'shop_not_found');
      await setStaff(db, request.params.id, request.body.email, request.body.password);
      return { ok: true };
    },
  );
}
