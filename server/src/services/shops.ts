import type { Db } from '../db/index.ts';
import { currencyMap } from '../lib/money.ts';

export interface ShopRow {
  id: string;
  slug: string;
  name: string;
  whatsapp: string;
  address: string;
  email: string;
  currency: string;
  rent_days: number;
  active: number;
  paid_until: string | null;
  created_at: string;
}

/** Shop addresses are /<slug>. These belong to the platform itself. */
const RESERVED = new Set(['admin', 'api', 'assets', 'health', 'media', 'share', 'v1', 'www', 'login', 'static', 'shop', 'shops']);
export const SLUG = '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$';
export const validSlug = (slug: string) => new RegExp(SLUG).test(slug) && !RESERVED.has(slug) && !slug.includes('--');

export const today = () => new Date().toISOString().slice(0, 10);

/** A shop takes requests while it is switched on and paid up. */
export const isOpen = (shop: ShopRow) => shop.active === 1 && (!shop.paid_until || shop.paid_until >= today());

export const shopBySlug = (db: Db, slug: string) => db.get<ShopRow>('SELECT * FROM shops WHERE slug = ?', slug);
export const shopById = (db: Db, id: string) => db.get<ShopRow>('SELECT * FROM shops WHERE id = ?', id);

/** What the shop's own page needs to know about it. */
export function publicShop(db: Db, shop: ShopRow) {
  const currency = currencyMap(db).get(shop.currency);
  return {
    slug: shop.slug, name: shop.name, whatsapp: shop.whatsapp, address: shop.address, rentDays: shop.rent_days,
    currency: { code: shop.currency, symbol: currency?.symbol_ar ?? shop.currency },
    open: isOpen(shop),
  };
}
