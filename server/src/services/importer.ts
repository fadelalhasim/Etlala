import { randomUUID } from 'node:crypto';
import { parse } from 'csv-parse/sync';
import { ApiError, type AppContext } from '../context.ts';
import { now, type Db } from '../db/index.ts';
import { CATEGORIES, COLORS, LENGTHS, SILHOUETTES, type Category, type ColorKey } from '../engine/data.ts';
import { currencyMap, toMinor } from '../lib/money.ts';
import { isWebUrl } from '../lib/security.ts';

/** Column names we accept, including the ones used by Google Merchant style feeds. */
const COLUMNS: Record<string, string[]> = {
  external_id: ['external_id', 'id', 'sku', 'item_id', 'product_id'],
  name_ar: ['name_ar', 'title_ar', 'الاسم'],
  name_en: ['name_en', 'title', 'name', 'product_name'],
  brand: ['brand', 'الماركة'],
  section: ['section', 'gender', 'القسم'],
  category: ['category', 'product_type', 'google_product_category', 'type', 'الفئة'],
  price: ['price', 'السعر'],
  sale_price: ['sale_price'],
  currency: ['currency', 'العملة'],
  color: ['color', 'colour', 'اللون'],
  silhouette: ['silhouette'],
  length: ['length'],
  formality: ['formality'],
  occasions: ['occasions'],
  modest: ['modest'],
  image_url: ['image_url', 'image_link', 'image', 'main_image'],
  buy_url: ['buy_url', 'link', 'url', 'product_url'],
  availability: ['availability', 'stock'],
};

/** Order matters: more specific words come first ("shirt dress" is a dress). */
const CATEGORY_WORDS: [Category, string[]][] = [
  ['abaya', ['abaya', 'عباية', 'عباءة', 'kaftan', 'قفطان']],
  ['thobe', ['thobe', 'thawb', 'dishdasha', 'kandura', 'ثوب', 'دشداشة', 'كندورة']],
  ['dress', ['dress', 'gown', 'فستان']],
  ['suit', ['suit', 'blazer', 'بدلة', 'بليزر']],
  ['outerwear', ['jacket', 'coat', 'cardigan', 'جاكيت', 'معطف', 'كارديجان']],
  ['headwear', ['hijab', 'shemagh', 'ghutra', 'حجاب', 'طرحة', 'شماغ', 'غترة', 'شيلة']],
  ['bag', ['handbag', 'clutch', 'tote', 'bag', 'حقيبة', 'شنطة']],
  ['shoes', ['shoes', 'shoe', 'heels', 'sandal', 'sneaker', 'loafer', 'boot', 'حذاء', 'كعب', 'صندل']],
  ['accessory', ['necklace', 'earring', 'bracelet', 'watch', 'belt', 'قلادة', 'أقراط', 'سوار', 'ساعة', 'حزام']],
  ['bottom', ['trousers', 'pants', 'jeans', 'skirt', 'بنطلون', 'بنطال', 'جينز', 'تنورة']],
  ['top', ['blouse', 'shirt', 'tshirt', 't-shirt', 'polo', 'sweater', 'top', 'بلوزة', 'قميص', 'تيشيرت', 'كنزة']],
];

const COLOR_WORDS: [ColorKey, string[]][] = [
  ['navy', ['navy', 'كحلي']],
  ['sky', ['sky', 'light blue', 'baby blue', 'سماوي']],
  ['teal', ['teal', 'turquoise', 'تركواز', 'تركوازي']],
  ['burgundy', ['burgundy', 'maroon', 'wine', 'عنابي', 'خمري']],
  ['blush', ['blush', 'dusty rose', 'rose', 'زهري', 'وردي هادئ']],
  ['lavender', ['lavender', 'lilac', 'خزامي', 'ليلكي']],
  ['mint', ['mint', 'نعناعي']],
  ['olive', ['olive', 'khaki', 'زيتي', 'كاكي']],
  ['ivory', ['ivory', 'cream', 'off white', 'عاجي', 'كريمي', 'أوف وايت']],
  ['camel', ['camel', 'tan', 'جملي']],
  ['beige', ['beige', 'nude', 'بيج']],
  ['mustard', ['mustard', 'خردلي']],
  ['rust', ['rust', 'terracotta', 'صدئي', 'تراكوتا']],
  ['coral', ['coral', 'peach', 'مرجاني', 'خوخي']],
  ['gold', ['gold', 'ذهبي']],
  ['silver', ['silver', 'فضي']],
  ['black', ['black', 'أسود', 'اسود']],
  ['white', ['white', 'أبيض', 'ابيض']],
  ['gray', ['gray', 'grey', 'charcoal', 'رمادي']],
  ['brown', ['brown', 'chocolate', 'بني']],
  ['red', ['red', 'أحمر', 'احمر']],
  ['pink', ['pink', 'fuchsia', 'وردي', 'فوشيا']],
  ['orange', ['orange', 'برتقالي']],
  ['purple', ['purple', 'violet', 'بنفسجي']],
  ['green', ['green', 'emerald', 'أخضر', 'اخضر', 'زمردي']],
  ['blue', ['blue', 'أزرق', 'ازرق']],
  ['mustard', ['yellow', 'أصفر', 'اصفر']],
];

const findWord = <T>(table: [T, string[]][], text: string): T | null =>
  table.find(([, words]) => words.some((word) => text.includes(word)))?.[0] ?? null;

export function detectCategory(text: string): Category | null {
  const value = text.toLowerCase();
  if ((CATEGORIES as readonly string[]).includes(value)) return value as Category;
  return findWord(CATEGORY_WORDS, value);
}

export function detectColor(text: string): ColorKey | null {
  const value = text.toLowerCase();
  if (value in COLORS) return value as ColorKey;
  return findWord(COLOR_WORDS, value);
}

function detectSection(text: string): 'women' | 'men' | null {
  const value = text.toLowerCase().trim();
  if (['women', 'woman', 'female', 'نسائي', 'نساء'].includes(value)) return 'women';
  if (['men', 'man', 'male', 'رجالي', 'رجال'].includes(value)) return 'men';
  return null;
}

/** Reads "199.00 SAR", "SAR 199" or "199". */
export function parsePrice(text: string): { amount: number; currency: string | null } | null {
  const number = text.replace(/,/g, '').match(/\d+(\.\d+)?/);
  if (!number) return null;
  const amount = Number(number[0]);
  if (!(amount > 0)) return null;
  return { amount, currency: text.match(/\b[A-Z]{3}\b/)?.[0] ?? null };
}

const isOutOfStock = (text: string) => ['out of stock', 'out_of_stock', 'unavailable', 'غير متوفر'].includes(text.toLowerCase().trim());

/** Maps a raw row to our field names, whichever feed format it came from. */
function normalize(row: Record<string, string>): Record<string, string> {
  const lower = new Map(Object.entries(row).map(([key, value]) => [key.trim().toLowerCase(), String(value ?? '').trim()]));
  const result: Record<string, string> = {};
  for (const [field, names] of Object.entries(COLUMNS)) {
    result[field] = names.map((name) => lower.get(name)).find((value) => value) ?? '';
  }
  return result;
}

export interface ImportOptions {
  /** Hide this store's feed products that are no longer in the file. */
  hideMissing?: boolean;
}

export interface ImportReport {
  id: string;
  created: number;
  updated: number;
  inReview: number;
  hidden: number;
  errors: { row: number; reason: string }[];
}

function validOccasions(db: Db, text: string): string[] {
  const known = new Set(db.all<{ id: string }>('SELECT id FROM occasions').map((row) => row.id));
  return text.split(/[|,]/).map((value) => value.trim()).filter((value) => known.has(value));
}

export function importProducts(
  ctx: AppContext, storeId: string, csv: string, source: string, options: ImportOptions = {},
): ImportReport {
  const { db } = ctx;
  if (!db.get('SELECT id FROM stores WHERE id = ?', storeId)) throw new ApiError(404, 'store_not_found');

  let rows: Record<string, string>[];
  try {
    rows = parse(csv.replace(/^﻿/, ''), {
      columns: true, skip_empty_lines: true, relax_column_count: true, trim: true,
      delimiter: csv.split('\n', 1)[0].includes('\t') ? '\t' : ',',
    });
  } catch {
    throw new ApiError(400, 'invalid_csv');
  }

  const currencies = currencyMap(db);
  const report: ImportReport = { id: randomUUID(), created: 0, updated: 0, inReview: 0, hidden: 0, errors: [] };
  const seen = new Set<string>();

  db.tx(() => {
    rows.forEach((raw, index) => {
      const row = normalize(raw);
      const line = index + 2; // the header is line 1
      const fail = (reason: string) => report.errors.push({ row: line, reason });

      const name = row.name_en || row.name_ar;
      if (!row.external_id) return fail('missing_id');
      if (!name) return fail('missing_name');
      if (!isWebUrl(row.buy_url)) return fail('invalid_buy_url');
      if (!isWebUrl(row.image_url)) return fail('invalid_image_url');

      const price = parsePrice(row.sale_price) ?? parsePrice(row.price);
      if (!price) return fail('invalid_price');
      const currency = currencies.get((row.currency || price.currency || '').toUpperCase());
      if (!currency) return fail('invalid_currency');
      const priceMinor = toMinor(price.amount, currency.decimals);

      seen.add(row.external_id);
      const outOfStock = isOutOfStock(row.availability);
      const existing = db.get<{ id: string; status: string; review_notes: string | null }>(
        'SELECT id, status, review_notes FROM products WHERE store_id = ? AND external_id = ?', storeId, row.external_id,
      );

      if (existing) {
        // Styling tags chosen by the team are kept. Only store facts are refreshed.
        let status = existing.status;
        let notes = existing.review_notes;
        if (outOfStock && status === 'active') {
          status = 'hidden';
          notes = 'out_of_stock';
          report.hidden++;
        } else if (!outOfStock && status === 'hidden' && notes === 'out_of_stock') {
          status = 'active';
          notes = null;
        }
        db.run(
          `UPDATE products SET price_minor = ?, currency = ?, image_url = ?, buy_url = ?, status = ?, review_notes = ?, updated_at = ?
           WHERE id = ?`,
          priceMinor, currency.code, row.image_url, row.buy_url, status, notes, now(), existing.id,
        );
        report.updated++;
        return;
      }

      const text = `${row.category} ${name} ${row.name_ar}`;
      const category = detectCategory(row.category) ?? detectCategory(text);
      const color = detectColor(row.color) ?? detectColor(text);
      const section = detectSection(row.section);
      const occasions = validOccasions(db, row.occasions);

      const missing = [
        !category && 'category', !color && 'color', !section && 'section', occasions.length === 0 && 'occasions',
      ].filter(Boolean);
      const silhouette = (SILHOUETTES as readonly string[]).includes(row.silhouette) ? row.silhouette : null;
      const length = (LENGTHS as readonly string[]).includes(row.length) ? row.length : null;
      const formality = Math.min(5, Math.max(1, Number(row.formality) || 3));
      const modest = ['1', 'true', 'yes', 'نعم'].includes(row.modest.toLowerCase()) ? 1 : 0;
      const status = outOfStock ? 'hidden' : missing.length ? 'review' : 'active';
      const notes = outOfStock ? 'out_of_stock' : missing.length ? `missing: ${missing.join(', ')}` : null;

      db.run(
        `INSERT INTO products (id, store_id, external_id, section, category, name_ar, name_en, brand, price_minor, currency,
                               color, silhouette, length, formality, occasions, modest, image_url, buy_url,
                               status, source, review_notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'feed', ?, ?, ?)`,
        randomUUID(), storeId, row.external_id, section ?? 'women', category ?? '', row.name_ar || name, row.name_en || name,
        row.brand || null, priceMinor, currency.code, color ?? '', silhouette, length, formality,
        JSON.stringify(occasions), modest, row.image_url, row.buy_url, status, notes, now(), now(),
      );
      report.created++;
      if (status === 'review') report.inReview++;
      if (status === 'hidden') report.hidden++;
    });

    if (options.hideMissing) {
      const products = db.all<{ id: string; external_id: string }>(
        `SELECT id, external_id FROM products WHERE store_id = ? AND source = 'feed' AND status = 'active'`, storeId,
      );
      for (const product of products) {
        if (seen.has(product.external_id)) continue;
        db.run(`UPDATE products SET status = 'hidden', review_notes = 'out_of_stock', updated_at = ? WHERE id = ?`, now(), product.id);
        report.hidden++;
      }
    }

    db.run(
      `INSERT INTO import_runs (id, store_id, source, created, updated, in_review, hidden, errors, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      report.id, storeId, source, report.created, report.updated, report.inReview, report.hidden,
      JSON.stringify(report.errors.slice(0, 100)), now(),
    );
  });
  return report;
}

const MAX_FEED_BYTES = 20 * 1024 * 1024;

/** Downloads a store's product feed. Only https links are accepted. */
export async function syncStoreFeed(ctx: AppContext, storeId: string): Promise<ImportReport> {
  const store = ctx.db.get<{ feed_url: string | null }>('SELECT feed_url FROM stores WHERE id = ?', storeId);
  if (!store) throw new ApiError(404, 'store_not_found');
  if (!store.feed_url?.startsWith('https://')) throw new ApiError(400, 'feed_url_required');

  const response = await fetch(store.feed_url, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!response?.ok) throw new ApiError(502, 'feed_unreachable');
  const text = await response.text();
  if (text.length > MAX_FEED_BYTES) throw new ApiError(413, 'feed_too_large');
  return importProducts(ctx, storeId, text, store.feed_url, { hideMissing: true });
}
