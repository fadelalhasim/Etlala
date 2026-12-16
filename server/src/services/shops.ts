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
  color: string;
  font: 'ruqaa' | 'naskh' | 'kufi';
  tagline: string;
  logo: string;
  kind: ShopKind;
  categories: string;
  can_rent: number;
  can_sell: number;
  can_fit: number;
  options_label: string;
}

/** Where each kind of shop starts. The shop can change all of it afterwards. */
export const KINDS = {
  rental: { categories: ['زفاف', 'خطوبة', 'حنّاء', 'سهرة', 'بدل', 'أطفال'], rent: true, sell: true, fit: true, options: 'المقاسات' },
  clothing: { categories: ['قمصان', 'تيشيرتات', 'بناطيل', 'جاكيتات', 'أحذية', 'إكسسوارات'], rent: false, sell: true, fit: false, options: 'المقاسات' },
  kids: { categories: ['أولاد', 'بنات', 'مواليد', 'أحذية', 'ألعاب'], rent: false, sell: true, fit: false, options: 'المقاسات أو الأعمار' },
  cosmetics: { categories: ['مكياج', 'عناية بالبشرة', 'عطور', 'شعر', 'أظافر'], rent: false, sell: true, fit: false, options: 'الدرجات' },
  other: { categories: ['عام'], rent: false, sell: true, fit: false, options: 'الخيارات' },
} as const;
export type ShopKind = keyof typeof KINDS;

export const categoriesOf = (shop: ShopRow): string[] => {
  try {
    return JSON.parse(shop.categories);
  } catch {
    return [];
  }
};

export const FONTS = ['ruqaa', 'naskh', 'kufi'] as const;
export const COLOR = '^#[0-9a-fA-F]{6}$';

/** How much darker than white a color is, by the WCAG formula. 4.5 keeps white text on it readable. */
export function contrastWithWhite(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export const logoUrl = (shop: ShopRow) => (shop.logo ? `/media/shop-${shop.id}/${shop.logo}` : null);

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
    look: { color: shop.color, font: shop.font, tagline: shop.tagline, logo: logoUrl(shop) },
    kind: shop.kind,
    categories: categoriesOf(shop),
    modes: { rent: shop.can_rent === 1, sell: shop.can_sell === 1, fit: shop.can_fit === 1 },
    optionsLabel: shop.options_label,
  };
}
