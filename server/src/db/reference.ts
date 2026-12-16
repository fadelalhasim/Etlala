import { now, type Db } from './index.ts';

/** Starting rates. Pegged currencies are stable; EGP moves, so review it in the admin panel. */
const CURRENCIES = [
  ['SAR', 2, 0.2667, 'ر.س', 'SAR', 'ريال سعودي', 'Saudi Riyal'],
  ['AED', 2, 0.2723, 'د.إ', 'AED', 'درهم إماراتي', 'UAE Dirham'],
  ['KWD', 3, 3.26, 'د.ك', 'KWD', 'دينار كويتي', 'Kuwaiti Dinar'],
  ['QAR', 2, 0.2747, 'ر.ق', 'QAR', 'ريال قطري', 'Qatari Riyal'],
  ['BHD', 3, 2.653, 'د.ب', 'BHD', 'دينار بحريني', 'Bahraini Dinar'],
  ['OMR', 3, 2.6, 'ر.ع', 'OMR', 'ريال عماني', 'Omani Rial'],
  ['JOD', 3, 1.41, 'د.أ', 'JOD', 'دينار أردني', 'Jordanian Dinar'],
  ['EGP', 2, 0.0205, 'ج.م', 'EGP', 'جنيه مصري', 'Egyptian Pound'],
  ['USD', 2, 1, '$', '$', 'دولار أمريكي', 'US Dollar'],
] as const;

const OCCASIONS = [
  ['casual', 'يومي', 'Everyday'],
  ['work', 'العمل', 'Work'],
  ['gathering', 'لقاء عائلي', 'Family gathering'],
  ['eid', 'العيد', 'Eid'],
  ['wedding', 'حفل زفاف', 'Wedding'],
  ['evening', 'سهرة', 'Evening out'],
  ['graduation', 'حفل تخرج', 'Graduation'],
  ['travel', 'سفر', 'Travel'],
] as const;

/** Placeholder prices in USD, converted per currency. Change them in the admin panel. */
const PACKS = [
  ['pack_1', 'إطلالة واحدة', 'One look', 1, 2.99],
  ['pack_5', '5 إطلالات', '5 looks', 5, 9.99],
  ['pack_15', '15 إطلالة', '15 looks', 15, 24.99],
] as const;

/** The 3D website's gowns. Ids match the models in web/public/models. */
const GOWNS = [
  ['lujain', 'wedding', 'لُجين', 'Lujain'],
  ['yasmin', 'wedding', 'ياسمين', 'Yasmin'],
  ['nada', 'wedding', 'ندى', 'Nada'],
  ['joori', 'engagement', 'جوري', 'Joori'],
  ['ghaim', 'engagement', 'غيم', 'Ghaim'],
  ['canaan', 'henna', 'كنعان', 'Canaan'],
  ['henna', 'henna', 'زيتونة', 'Zaytouna'],
  ['layl', 'evening', 'ليل', 'Layl'],
  ['toot', 'evening', 'توت', 'Toot'],
  ['thobe-gaza', 'heritage', 'غزة', 'Gaza'],
  ['thobe-majdal', 'heritage', 'المجدل', 'Al-Majdal'],
  ['thobe-isdud', 'heritage', 'أسدود', 'Isdud'],
  ['thobe-dajan', 'heritage', 'بيت دجن', 'Beit Dajan'],
  ['thobe-ramla', 'heritage', 'الرملة', 'Ramla'],
  ['thobe-quds', 'heritage', 'القدس', 'Jerusalem'],
  ['thobe-ramallah', 'heritage', 'رام الله', 'Ramallah'],
  ['thobe-bethlehem', 'heritage', 'بيت لحم', 'Bethlehem'],
  ['thobe-khalil', 'heritage', 'الخليل', 'Hebron'],
  ['thobe-beersheba', 'heritage', 'بئر السبع', 'Beersheba'],
  ['thobe-jericho', 'heritage', 'أريحا', 'Jericho'],
  ['thobe-nablus', 'heritage', 'نابلس', 'Nablus'],
  ['thobe-jalil', 'heritage', 'الجليل', 'Galilee'],
] as const;

/** Rounds a converted price to a tidy figure in that currency. */
function tidyPrice(amount: number, decimals: number): number {
  const rounded = amount >= 50 ? Math.round(amount) : amount >= 5 ? Math.round(amount * 2) / 2 : Math.ceil(amount * 10) / 10;
  return Math.round(rounded * 10 ** decimals);
}

/** Inserts the data the app cannot run without. Safe on every boot: it never overwrites edits. */
export function seedReference(db: Db) {
  db.tx(() => {
    for (const [code, decimals, rate, symbolAr, symbolEn, nameAr, nameEn] of CURRENCIES) {
      db.run(
        `INSERT OR IGNORE INTO currencies (code, decimals, usd_rate, symbol_ar, symbol_en, name_ar, name_en, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        code, decimals, rate, symbolAr, symbolEn, nameAr, nameEn, now(),
      );
    }
    OCCASIONS.forEach(([id, nameAr, nameEn], index) => {
      db.run('INSERT OR IGNORE INTO occasions (id, name_ar, name_en, sort) VALUES (?, ?, ?, ?)', id, nameAr, nameEn, index);
    });
    PACKS.forEach(([id, nameAr, nameEn, credits, usd], index) => {
      db.run(
        'INSERT OR IGNORE INTO credit_packs (id, name_ar, name_en, credits, sort) VALUES (?, ?, ?, ?, ?)',
        id, nameAr, nameEn, credits, index,
      );
      for (const [code, decimals, rate] of CURRENCIES) {
        db.run(
          'INSERT OR IGNORE INTO pack_prices (pack_id, currency, amount_minor) VALUES (?, ?, ?)',
          id, code, tidyPrice(usd / rate, decimals),
        );
      }
    });
    GOWNS.forEach(([id, collection, nameAr, nameEn], index) => {
      db.run(
        `INSERT INTO gowns (id, collection, name_ar, name_en, sort) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET sort = excluded.sort`,
        id, collection, nameAr, nameEn, index,
      );
    });
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('free_credits', '1')`);
  });
}

export function getSetting(db: Db, key: string, fallback: string): string {
  return db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? fallback;
}
