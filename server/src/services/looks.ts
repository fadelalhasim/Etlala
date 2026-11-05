import { randomUUID } from 'node:crypto';
import { ApiError, type AppContext } from '../context.ts';
import { now, type Db } from '../db/index.ts';
import { recommend, skinReason, type CatalogItem } from '../engine/index.ts';
import type { Section, Undertone } from '../engine/data.ts';
import { convertMinor, currencyMap, toMinor, type Currency } from '../lib/money.ts';
import { addCredits, creditBalance } from './credits.ts';

export interface ProfileRow {
  user_id: string;
  section: Section;
  skin_depth: number;
  undertone: Undertone;
  body_shape: string;
  height_cm: number;
  weight_kg: number;
  modest: number;
}

interface ProductRow {
  id: string;
  store_id: string;
  section: Section;
  category: CatalogItem['category'];
  name_ar: string;
  name_en: string;
  brand: string | null;
  price_minor: number;
  currency: string;
  color: CatalogItem['color'];
  silhouette: string | null;
  length: string | null;
  formality: number;
  occasions: string;
  modest: number;
  image_url: string;
  status: string;
  store_ar: string;
  store_en: string;
}

interface LookRow {
  id: string;
  user_id: string;
  occasion: string;
  budget_minor: number;
  currency: string;
  template: string;
  total_minor: number;
  size_hint: string | null;
  reasons: string;
  alternatives: string;
  saved: number;
  created_at: string;
}

const PRODUCT_SELECT = `
  SELECT p.*, s.name_ar AS store_ar, s.name_en AS store_en
  FROM products p JOIN stores s ON s.id = p.store_id`;

function loadCatalog(db: Db, section: Section, target: Currency, currencies: Map<string, Currency>): CatalogItem[] {
  const rows = db.all<ProductRow>(
    `${PRODUCT_SELECT} WHERE p.status = 'active' AND s.active = 1 AND p.section = ?`, section,
  );
  return rows.map((row) => ({
    id: row.id,
    section: row.section,
    category: row.category,
    color: row.color,
    silhouette: row.silhouette,
    length: row.length,
    formality: row.formality,
    occasions: JSON.parse(row.occasions) as string[],
    modest: row.modest === 1,
    priceMinor: convertMinor(row.price_minor, currencies.get(row.currency)!, target),
  }));
}

export interface LookInput {
  occasion: string;
  budget: number;
  currency: string;
}

/**
 * Builds a look and spends one credit, in a single transaction. A customer is
 * never charged when no look could be built.
 */
export function createLook(ctx: AppContext, userId: string, input: LookInput) {
  const { db } = ctx;
  const profile = db.get<ProfileRow>('SELECT * FROM profiles WHERE user_id = ?', userId);
  if (!profile) throw new ApiError(409, 'profile_required');

  const occasion = db.get<{ name_ar: string; name_en: string }>(
    'SELECT name_ar, name_en FROM occasions WHERE id = ? AND active = 1', input.occasion,
  );
  if (!occasion) throw new ApiError(400, 'invalid_occasion');

  const currencies = currencyMap(db);
  const currency = currencies.get(input.currency);
  if (!currency?.active) throw new ApiError(400, 'invalid_currency');

  if (creditBalance(db, userId) < 1) throw new ApiError(402, 'no_credits');

  const budgetMinor = toMinor(input.budget, currency.decimals);
  const recent = db.all<{ product_id: string }>(
    `SELECT li.product_id FROM look_items li
     WHERE li.look_id IN (SELECT id FROM looks WHERE user_id = ? ORDER BY created_at DESC LIMIT 5)`,
    userId,
  );
  const lookCount = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM looks WHERE user_id = ?', userId)!.n;

  const outcome = recommend(loadCatalog(db, profile.section, currency, currencies), {
    section: profile.section,
    skinDepth: profile.skin_depth,
    undertone: profile.undertone,
    bodyShape: profile.body_shape,
    heightCm: profile.height_cm,
    weightKg: profile.weight_kg,
    modest: profile.modest === 1,
    occasion: input.occasion,
    occasionName: { ar: occasion.name_ar, en: occasion.name_en },
    budgetMinor,
    recentProductIds: new Set(recent.map((row) => row.product_id)),
    seed: lookCount + 1,
  });

  if (!outcome.ok) {
    throw new ApiError(422, 'no_look', { minBudgetMinor: outcome.minBudgetMinor, currency: currency.code });
  }

  const { look } = outcome;
  const id = randomUUID();
  db.tx(() => {
    if (creditBalance(db, userId) < 1) throw new ApiError(402, 'no_credits');
    db.run(
      `INSERT INTO looks (id, user_id, occasion, budget_minor, currency, template, total_minor, score,
                          size_hint, reasons, alternatives, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, userId, input.occasion, budgetMinor, currency.code, look.templateId, look.totalMinor, look.score,
      look.sizeHint, JSON.stringify(look.reasons), JSON.stringify(look.alternatives), now(),
    );
    look.items.forEach(({ slot, item }, position) => {
      db.run(
        'INSERT INTO look_items (look_id, slot, product_id, price_minor, position) VALUES (?, ?, ?, ?, ?)',
        id, slot, item.id, item.priceMinor, position,
      );
    });
    addCredits(db, userId, -1, 'look', id);
  });
  return getLook(ctx, userId, id);
}

const absolute = (ctx: AppContext, url: string) => (url.startsWith('/') ? `${ctx.config.publicUrl}${url}` : url);

function presentProduct(ctx: AppContext, row: ProductRow, priceMinor: number, lookId: string) {
  return {
    productId: row.id,
    name: { ar: row.name_ar, en: row.name_en },
    brand: row.brand,
    store: { ar: row.store_ar, en: row.store_en },
    color: row.color,
    priceMinor,
    image: absolute(ctx, row.image_url),
    // Goes through our redirect so the click is counted and the affiliate tag added.
    buyUrl: `${ctx.config.publicUrl}/r/${row.id}?l=${lookId}`,
    available: row.status === 'active',
  };
}

function presentLook(ctx: AppContext, look: LookRow) {
  const { db } = ctx;
  const currencies = currencyMap(db);
  const target = currencies.get(look.currency)!;
  const productById = (id: string) => db.get<ProductRow>(`${PRODUCT_SELECT} WHERE p.id = ?`, id);

  const rows = db.all<{ slot: string; product_id: string; price_minor: number }>(
    'SELECT slot, product_id, price_minor FROM look_items WHERE look_id = ? ORDER BY position', look.id,
  );
  const alternatives = JSON.parse(look.alternatives) as Record<string, string[]>;
  const occasion = db.get<{ name_ar: string; name_en: string }>(
    'SELECT name_ar, name_en FROM occasions WHERE id = ?', look.occasion,
  );

  const items = rows.map((row) => ({
    slot: row.slot,
    ...presentProduct(ctx, productById(row.product_id)!, row.price_minor, look.id),
    alternatives: (alternatives[row.slot] ?? []).flatMap((productId) => {
      const product = productById(productId);
      if (!product || product.status !== 'active') return [];
      const price = convertMinor(product.price_minor, currencies.get(product.currency)!, target);
      return [presentProduct(ctx, product, price, look.id)];
    }),
  }));

  return {
    id: look.id,
    occasion: { id: look.occasion, name: { ar: occasion?.name_ar ?? '', en: occasion?.name_en ?? '' } },
    currency: look.currency,
    budgetMinor: look.budget_minor,
    totalMinor: look.total_minor,
    sizeHint: look.size_hint,
    reasons: JSON.parse(look.reasons),
    saved: look.saved === 1,
    createdAt: look.created_at,
    items,
  };
}

function ownedLook(ctx: AppContext, userId: string, id: string): LookRow {
  const look = ctx.db.get<LookRow>('SELECT * FROM looks WHERE id = ? AND user_id = ?', id, userId);
  if (!look) throw new ApiError(404, 'look_not_found');
  return look;
}

export const getLook = (ctx: AppContext, userId: string, id: string) => presentLook(ctx, ownedLook(ctx, userId, id));

export function listLooks(ctx: AppContext, userId: string) {
  const rows = ctx.db.all<LookRow>('SELECT * FROM looks WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', userId);
  return rows.map((row) => presentLook(ctx, row));
}

/** Replaces one piece with one of the look's own alternatives. This is free. */
export function swapItem(ctx: AppContext, userId: string, lookId: string, slot: string, productId: string) {
  const { db } = ctx;
  const look = ownedLook(ctx, userId, lookId);
  const alternatives = JSON.parse(look.alternatives) as Record<string, string[]>;
  if (!alternatives[slot]?.includes(productId)) throw new ApiError(400, 'invalid_swap');

  const current = db.get<{ product_id: string; price_minor: number }>(
    'SELECT product_id, price_minor FROM look_items WHERE look_id = ? AND slot = ?', lookId, slot,
  );
  const product = db.get<ProductRow>(`${PRODUCT_SELECT} WHERE p.id = ?`, productId);
  if (!current || !product || product.status !== 'active') throw new ApiError(400, 'invalid_swap');

  const currencies = currencyMap(db);
  const price = convertMinor(product.price_minor, currencies.get(product.currency)!, currencies.get(look.currency)!);
  const total = look.total_minor - current.price_minor + price;
  if (total > look.budget_minor) throw new ApiError(400, 'over_budget');

  // The old piece becomes an alternative, so the customer can swap back.
  alternatives[slot] = alternatives[slot].map((id) => (id === productId ? current.product_id : id));

  // The explanation names the main piece's color, so it must follow that piece.
  const main = db.get<{ slot: string }>('SELECT slot FROM look_items WHERE look_id = ? ORDER BY position LIMIT 1', lookId)!;
  const profile = db.get<ProfileRow>('SELECT * FROM profiles WHERE user_id = ?', userId);
  const reasons = (JSON.parse(look.reasons) as { key: string }[]).map((reason) =>
    reason.key === 'skin' && slot === main.slot && profile ? skinReason(product.color, profile.skin_depth, profile.undertone) : reason,
  );

  db.tx(() => {
    db.run('UPDATE look_items SET product_id = ?, price_minor = ? WHERE look_id = ? AND slot = ?', productId, price, lookId, slot);
    db.run('UPDATE looks SET total_minor = ?, alternatives = ?, reasons = ? WHERE id = ?', total, JSON.stringify(alternatives), JSON.stringify(reasons), lookId);
  });
  return getLook(ctx, userId, lookId);
}

export function setSaved(ctx: AppContext, userId: string, lookId: string, saved: boolean) {
  ownedLook(ctx, userId, lookId);
  ctx.db.run('UPDATE looks SET saved = ? WHERE id = ?', saved ? 1 : 0, lookId);
  return getLook(ctx, userId, lookId);
}

export function deleteLook(ctx: AppContext, userId: string, lookId: string) {
  ownedLook(ctx, userId, lookId);
  ctx.db.run('DELETE FROM looks WHERE id = ?', lookId);
}
