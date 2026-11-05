import { COLORS, type Category, type ColorKey, type Section } from '../engine/data.ts';
import { now, type Db } from './index.ts';

/**
 * A made-up catalog for trying the app. The store, brands and links are all
 * fictional (links point to example.com), and rows are marked source='demo' so
 * they can be removed in one step before launch.
 */

const DEMO_STORE_ID = 'demo-store';
const BRANDS = ['Atelier Demo', 'Studio Sample', 'Maison Test'];

interface Base {
  ar: string;
  en: string;
  section: Section;
  category: Category;
  shape: string;
  price: number; // SAR
  formality: number;
  occasions: string[];
  colors: ColorKey[];
  silhouette?: string;
  length?: string;
  modest?: boolean;
}

const EVERYDAY = ['casual', 'travel'];
const SMART = ['work', 'gathering'];
const FESTIVE = ['eid', 'gathering', 'graduation'];
const FORMAL = ['wedding', 'evening', 'graduation'];
const ALL = ['casual', 'travel', 'work', 'gathering', 'eid', 'wedding', 'evening', 'graduation'];

const w = (
  ar: string, en: string, category: Category, shape: string, price: number, formality: number,
  occasions: string[], colors: ColorKey[], silhouette?: string, length?: string, modest = false,
): Base => ({ ar, en, section: 'women', category, shape, price, formality, occasions, colors, silhouette, length, modest });

const m = (
  ar: string, en: string, category: Category, shape: string, price: number, formality: number,
  occasions: string[], colors: ColorKey[], silhouette?: string,
): Base => ({ ar, en, section: 'men', category, shape, price, formality, occasions, colors, silhouette });

const BASES: Base[] = [
  // Women: dresses
  w('فستان لف ميدي', 'Wrap midi dress', 'dress', 'dress', 420, 3, [...SMART, 'eid'], ['navy', 'burgundy', 'green', 'rust', 'blush'], 'wrap', 'midi'),
  w('فستان قصة A طويل', 'A-line maxi dress', 'dress', 'maxi', 560, 4, [...FESTIVE, 'wedding'], ['teal', 'burgundy', 'navy', 'mustard', 'lavender'], 'a_line', 'maxi', true),
  w('فستان سهرة ساتان', 'Satin evening gown', 'dress', 'maxi', 980, 5, FORMAL, ['black', 'green', 'burgundy', 'blue', 'gold'], 'fitted', 'maxi'),
  w('فستان سهرة محتشم بأكمام', 'Long-sleeve modest gown', 'dress', 'maxi', 890, 5, FORMAL, ['navy', 'green', 'purple', 'blush', 'burgundy'], 'a_line', 'maxi', true),
  w('فستان إمباير ناعم', 'Soft empire dress', 'dress', 'dress', 380, 3, [...FESTIVE, 'casual'], ['coral', 'sky', 'ivory', 'pink', 'olive'], 'empire', 'midi'),
  w('فستان قطني انسيابي', 'Flowy cotton dress', 'dress', 'maxi', 260, 2, ['casual', 'travel', 'gathering'], ['olive', 'ivory', 'sky', 'mustard', 'rust'], 'flowy', 'maxi', true),
  w('فستان مستقيم أنيق', 'Tailored shift dress', 'dress', 'dress', 340, 3, SMART, ['black', 'navy', 'gray', 'camel'], 'straight', 'midi'),

  // Women: abayas
  w('عباية كريب كلاسيكية', 'Classic crepe abaya', 'abaya', 'abaya', 360, 3, [...SMART, 'casual', 'travel'], ['black', 'navy', 'brown', 'gray'], 'flowy', 'maxi', true),
  w('عباية مطرزة للمناسبات', 'Embroidered occasion abaya', 'abaya', 'abaya', 820, 5, [...FORMAL, 'eid'], ['black', 'navy', 'burgundy', 'green'], 'a_line', 'maxi', true),
  w('عباية كتان خفيفة', 'Light linen abaya', 'abaya', 'abaya', 300, 2, ['casual', 'travel', 'gathering'], ['beige', 'olive', 'ivory', 'camel'], 'straight', 'maxi', true),
  w('عباية مفتوحة بحزام', 'Open belted abaya', 'abaya', 'abaya', 520, 4, FESTIVE, ['camel', 'teal', 'lavender', 'blush', 'black'], 'wrap', 'maxi', true),

  // Women: tops
  w('بلوزة حرير بأكمام طويلة', 'Long-sleeve silk blouse', 'top', 'top', 240, 3, [...SMART, 'eid'], ['ivory', 'blush', 'navy', 'green', 'burgundy'], 'flowy', 'regular', true),
  w('قميص قطني كلاسيكي', 'Classic cotton shirt', 'top', 'shirt', 170, 3, [...SMART, 'casual'], ['white', 'sky', 'beige', 'pink'], 'straight', 'regular', true),
  w('بلوزة لف محددة', 'Defined wrap blouse', 'top', 'top', 210, 3, [...SMART, 'graduation'], ['teal', 'coral', 'purple', 'black'], 'wrap', 'regular'),
  w('تيشيرت قطني ناعم', 'Soft cotton tee', 'top', 'top', 90, 1, EVERYDAY, ['white', 'black', 'gray', 'olive', 'mint'], 'fitted', 'regular'),
  w('كنزة تريكو واسعة', 'Relaxed knit sweater', 'top', 'top', 190, 2, EVERYDAY, ['camel', 'ivory', 'gray', 'rust', 'lavender'], 'oversized', 'regular', true),
  w('بلوزة مهيكلة بكتف بارز', 'Structured shoulder top', 'top', 'top', 260, 4, ['evening', 'graduation', 'eid'], ['black', 'white', 'gold', 'blue'], 'structured', 'regular'),

  // Women: bottoms
  w('بنطلون واسع عالي الخصر', 'High-waist wide trousers', 'bottom', 'wide', 280, 3, [...SMART, 'eid'], ['black', 'navy', 'camel', 'ivory', 'olive'], 'wide_leg', 'maxi', true),
  w('تنورة قصة A ميدي', 'A-line midi skirt', 'bottom', 'skirt', 230, 3, [...SMART, 'eid'], ['navy', 'burgundy', 'mustard', 'green', 'beige'], 'a_line', 'midi'),
  w('تنورة طويلة انسيابية', 'Flowing maxi skirt', 'bottom', 'skirt', 250, 3, [...FESTIVE, 'casual', 'work'], ['black', 'teal', 'rust', 'lavender', 'blush'], 'flowy', 'maxi', true),
  w('بنطلون مستقيم رسمي', 'Straight tailored trousers', 'bottom', 'trousers', 260, 3, SMART, ['black', 'gray', 'navy', 'brown'], 'straight', 'maxi', true),
  w('جينز عالي الخصر', 'High-rise jeans', 'bottom', 'trousers', 200, 1, EVERYDAY, ['blue', 'navy', 'black'], 'high_waist', 'regular', true),
  w('بنطلون ساتان للمناسبات', 'Satin occasion trousers', 'bottom', 'wide', 340, 4, ['evening', 'graduation', 'eid'], ['black', 'burgundy', 'ivory', 'green'], 'wide_leg', 'maxi', true),

  // Women: layers
  w('بليزر مفصل', 'Tailored blazer', 'outerwear', 'blazer', 380, 4, [...SMART, 'graduation'], ['black', 'navy', 'camel', 'ivory'], 'structured', 'regular', true),
  w('كارديجان طويل', 'Long cardigan', 'outerwear', 'coat', 240, 2, EVERYDAY, ['beige', 'gray', 'camel', 'olive'], 'flowy', 'maxi', true),
  w('معطف صوف خفيف', 'Light wool coat', 'outerwear', 'coat', 620, 4, [...SMART, 'evening', 'travel'], ['camel', 'black', 'gray', 'burgundy'], 'straight', 'maxi', true),

  // Women: shoes, bags, accessories, headwear
  w('حذاء كعب كلاسيكي', 'Classic pumps', 'shoes', 'heel', 280, 4, [...FORMAL, ...SMART, 'eid'], ['black', 'beige', 'burgundy', 'navy', 'gold']),
  w('صندل سهرة لامع', 'Evening sandals', 'shoes', 'heel', 340, 5, FORMAL, ['gold', 'silver', 'black', 'blush']),
  w('حذاء مسطح جلدي', 'Leather flats', 'shoes', 'loafer', 190, 2, [...EVERYDAY, 'work', 'gathering', 'eid'], ['black', 'camel', 'beige', 'brown']),
  w('حذاء رياضي أبيض', 'Clean white sneakers', 'shoes', 'loafer', 230, 1, EVERYDAY, ['white', 'ivory', 'gray']),
  w('حقيبة يد مهيكلة', 'Structured handbag', 'bag', 'bag', 420, 3, [...SMART, 'eid', 'graduation'], ['black', 'camel', 'burgundy', 'navy', 'ivory']),
  w('حقيبة سهرة صغيرة', 'Mini evening clutch', 'bag', 'bag', 260, 5, [...FORMAL, 'eid'], ['gold', 'silver', 'black', 'blush']),
  w('حقيبة كتف يومية', 'Everyday shoulder bag', 'bag', 'bag', 210, 2, [...EVERYDAY, 'gathering'], ['brown', 'beige', 'black', 'olive']),
  w('قلادة ناعمة', 'Delicate necklace', 'accessory', 'necklace', 120, 3, ALL, ['gold', 'silver']),
  w('قلادة بارزة للمناسبات', 'Statement necklace', 'accessory', 'necklace', 240, 5, [...FORMAL, 'eid'], ['gold', 'silver']),
  w('ساعة نسائية رفيعة', 'Slim ladies watch', 'accessory', 'watch', 320, 3, [...SMART, 'casual', 'travel'], ['gold', 'silver', 'brown']),
  w('طرحة شيفون', 'Chiffon hijab', 'headwear', 'scarf', 70, 3, ALL, ['black', 'beige', 'blush', 'navy', 'ivory', 'burgundy', 'teal']),
  w('طرحة حرير للمناسبات', 'Silk occasion hijab', 'headwear', 'scarf', 150, 5, [...FORMAL, 'eid'], ['gold', 'ivory', 'green', 'burgundy']),

  // Men: tops
  m('قميص قطني رسمي', 'Crisp cotton shirt', 'top', 'shirt', 190, 3, [...SMART, 'eid', 'graduation', 'wedding', 'evening'], ['white', 'sky', 'ivory', 'gray'], 'structured'),
  m('قميص كتان', 'Linen shirt', 'top', 'shirt', 170, 2, [...EVERYDAY, 'gathering'], ['ivory', 'sky', 'olive', 'beige', 'navy'], 'straight'),
  m('قميص بولو', 'Knit polo', 'top', 'top', 140, 2, [...EVERYDAY, 'gathering'], ['navy', 'burgundy', 'green', 'white', 'teal'], 'tapered'),
  m('تيشيرت قطني ثقيل', 'Heavy cotton tee', 'top', 'top', 90, 1, EVERYDAY, ['black', 'white', 'gray', 'olive'], 'slim'),
  m('قميص ضيق القصة', 'Slim dress shirt', 'top', 'shirt', 210, 4, [...FORMAL, 'work'], ['white', 'black', 'blue'], 'slim'),

  // Men: bottoms
  m('بنطلون تشينو', 'Chino trousers', 'bottom', 'trousers', 180, 2, [...EVERYDAY, 'work', 'gathering'], ['beige', 'navy', 'olive', 'gray', 'camel'], 'tapered'),
  m('بنطلون رسمي مستقيم', 'Straight dress trousers', 'bottom', 'trousers', 240, 4, [...SMART, 'eid', 'graduation'], ['black', 'navy', 'gray', 'brown'], 'straight'),
  m('جينز داكن', 'Dark denim jeans', 'bottom', 'trousers', 200, 1, EVERYDAY, ['navy', 'black', 'blue'], 'slim'),

  // Men: suits and thobes
  m('بدلة مفصلة كلاسيكية', 'Classic tailored suit', 'suit', 'blazer', 1150, 5, [...FORMAL, 'work', 'eid'], ['navy', 'black', 'gray', 'brown'], 'structured'),
  m('بدلة ضيقة القصة', 'Slim-cut suit', 'suit', 'blazer', 980, 5, FORMAL, ['navy', 'gray', 'burgundy', 'green'], 'slim'),
  m('بليزر كتان خفيف', 'Light linen blazer', 'suit', 'blazer', 560, 4, ['gathering', 'evening', 'graduation', 'eid'], ['beige', 'navy', 'olive', 'camel'], 'tapered'),
  m('ثوب كلاسيكي', 'Classic thobe', 'thobe', 'thobe', 260, 3, [...SMART, 'casual', 'eid', 'travel'], ['white', 'ivory', 'beige', 'gray'], 'straight'),
  m('ثوب فاخر للمناسبات', 'Fine occasion thobe', 'thobe', 'thobe', 480, 5, [...FORMAL, 'eid'], ['white', 'ivory', 'navy', 'black'], 'structured'),
  m('ثوب شتوي', 'Winter wool thobe', 'thobe', 'thobe', 340, 3, [...SMART, 'casual'], ['navy', 'gray', 'brown', 'olive'], 'tapered'),

  // Men: layers, shoes, accessories, headwear
  m('جاكيت خفيف', 'Light bomber jacket', 'outerwear', 'blazer', 320, 2, EVERYDAY, ['navy', 'olive', 'black', 'camel'], 'tapered'),
  m('معطف طويل', 'Long overcoat', 'outerwear', 'coat', 680, 4, [...SMART, 'evening', 'travel'], ['camel', 'gray', 'navy', 'black'], 'straight'),
  m('حذاء جلدي رسمي', 'Leather oxfords', 'shoes', 'loafer', 340, 5, [...FORMAL, ...SMART, 'eid'], ['black', 'brown', 'burgundy']),
  m('حذاء لوفر', 'Leather loafers', 'shoes', 'loafer', 280, 3, [...SMART, 'eid', 'casual', 'graduation'], ['brown', 'black', 'camel', 'navy']),
  m('حذاء رياضي بسيط', 'Minimal sneakers', 'shoes', 'loafer', 240, 1, EVERYDAY, ['white', 'gray', 'black']),
  m('نعال جلدي شرقي', 'Leather sandals', 'shoes', 'loafer', 220, 3, ['casual', 'gathering', 'eid', 'work', 'wedding', 'evening', 'graduation', 'travel'], ['brown', 'black', 'camel']),
  m('ساعة كلاسيكية', 'Classic watch', 'accessory', 'watch', 420, 4, ALL, ['silver', 'gold', 'brown', 'black']),
  m('حزام جلدي', 'Leather belt', 'accessory', 'belt', 130, 3, ALL, ['black', 'brown']),
  m('شماغ قطني', 'Cotton shemagh', 'headwear', 'scarf', 180, 3, ALL, ['red', 'white']),
  m('غترة بيضاء فاخرة', 'Fine white ghutra', 'headwear', 'scarf', 240, 5, [...FORMAL, 'eid'], ['white', 'ivory']),
];

export function seedDemoCatalog(db: Db): number {
  let count = 0;
  db.tx(() => {
    db.run(
      `INSERT OR IGNORE INTO stores (id, name_ar, name_en, website, is_demo, created_at)
       VALUES (?, 'متجر تجريبي', 'Demo Store', 'https://example.com', 1, ?)`,
      DEMO_STORE_ID, now(),
    );
    BASES.forEach((base, baseIndex) => {
      base.colors.forEach((color, colorIndex) => {
        const id = `demo-${baseIndex}-${color}`;
        const info = COLORS[color];
        // Small differences so colorways are not all the same price.
        const price = base.price + ((colorIndex * 37 + baseIndex * 13) % 7) * 10;
        const result = db.run(
          `INSERT OR IGNORE INTO products (id, store_id, external_id, section, category, name_ar, name_en, brand, price_minor,
             currency, color, silhouette, length, formality, occasions, modest, image_url, buy_url, status, source, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SAR', ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'demo', ?, ?)`,
          id, DEMO_STORE_ID, id, base.section, base.category,
          `${base.ar} باللون ${info.ar}`, `${base.en} in ${info.en}`,
          BRANDS[(baseIndex + colorIndex) % BRANDS.length], price * 100, color, base.silhouette ?? null, base.length ?? null,
          base.formality, JSON.stringify(base.occasions), base.modest ? 1 : 0,
          `/demo-img/${base.shape}/${color}.svg`, `https://example.com/demo/${id}`, now(), now(),
        );
        count += Number(result.changes);
      });
    });
  });
  return count;
}

/** Removes everything fictional, including looks built from it, before launch. */
export function clearDemoCatalog(db: Db) {
  return db.tx(() => {
    const looks = db.run(
      `DELETE FROM looks WHERE id IN (
         SELECT li.look_id FROM look_items li JOIN products p ON p.id = li.product_id WHERE p.source = 'demo')`,
    );
    db.run(`DELETE FROM clicks WHERE product_id IN (SELECT id FROM products WHERE source = 'demo')`);
    const products = db.run(`DELETE FROM products WHERE source = 'demo'`);
    db.run(`DELETE FROM import_runs WHERE store_id IN (SELECT id FROM stores WHERE is_demo = 1)`);
    db.run('DELETE FROM stores WHERE is_demo = 1 AND id NOT IN (SELECT store_id FROM products)');
    return { products: Number(products.changes), looks: Number(looks.changes) };
  });
}
