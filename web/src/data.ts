import { CITY_GOWNS } from './heritage';

export type Lang = 'ar' | 'en';
export interface Bi { ar: string; en: string }
export type CollectionId = 'wedding' | 'engagement' | 'henna' | 'evening' | 'heritage';
export type FabricId = 'satin' | 'crepe' | 'velvet';
export type TrimId = 'lace' | 'tatreez' | 'none';

export interface Swatch { id: string; name: Bi; hex: string }

export interface Gown {
  id: string;
  collection: CollectionId;
  name: Bi;
  line: Bi;
  colors: Swatch[];
  fabric: FabricId;
  trim: TrimId;
  /** Thread color of the lace or embroidery. */
  thread: string;
  /** A sheer tulle layer over the skirt. */
  tulle?: boolean;
  /** Sleeves cut from lace instead of the gown's fabric. */
  sheerSleeves?: boolean;
  veil?: boolean;
  /** The hem runs along the floor behind, and can be picked up. */
  train?: boolean;
  /** Set for the traditional city dresses. See heritage.ts. */
  city?: string;
  price?: { amount: number; symbol: Bi } | null;
}

/** Wall colors come from mlabbas, the sugared almonds given at weddings. */
export const COLLECTIONS: { id: CollectionId; name: Bi; wall: string }[] = [
  { id: 'wedding', name: { ar: 'الزفاف', en: 'Wedding' }, wall: '#B4C8AE' },
  { id: 'engagement', name: { ar: 'الخطوبة', en: 'Engagement' }, wall: '#EDBFC3' },
  { id: 'henna', name: { ar: 'الحنّاء', en: 'Henna night' }, wall: '#DFA24A' },
  { id: 'evening', name: { ar: 'السهرة', en: 'Evening' }, wall: '#A3B5D6' },
  { id: 'heritage', name: { ar: 'أثواب المدن', en: 'City dresses' }, wall: '#C9B8DC' },
];

const c = (id: string, ar: string, en: string, hex: string): Swatch => ({ id, name: { ar, en }, hex });
const WHITE = c('white', 'أبيض ثلجي', 'Snow white', '#F6F6F4');
const IVORY = c('ivory', 'عاجي', 'Ivory', '#F3EAD8');
const CHAMPAGNE = c('champagne', 'شمبانيا', 'Champagne', '#E2C9A6');
const BLUSH = c('blush', 'وردي هادئ', 'Blush', '#EBC7C2');

export const GOWNS: Gown[] = [
  {
    id: 'lujain', collection: 'wedding', name: { ar: 'لُجين', en: 'Lujain' },
    line: { ar: 'ساتان ثقيل بكسرات عميقة وذيل يمتد خلفك حول القاعة.', en: 'Heavy satin in deep pleats, with a train that follows you around the hall.' },
    colors: [IVORY, WHITE, CHAMPAGNE, BLUSH], fabric: 'satin', trim: 'none', train: true, thread: '#FFFFFF', veil: true,
  },
  {
    id: 'yasmin', collection: 'wedding', name: { ar: 'ياسمين', en: 'Yasmin' },
    line: { ar: 'دانتيل بأكمام طويلة وطبقة تول خفيفة، لعروس تحب الستر والنعومة.', en: 'Long lace sleeves under a light layer of tulle, for a bride who wants soft and covered.' },
    colors: [WHITE, IVORY, BLUSH, CHAMPAGNE], fabric: 'crepe', trim: 'lace', train: true, thread: '#FFFFFF', tulle: true, sheerSleeves: true, veil: true,
  },
  {
    id: 'nada', collection: 'wedding', name: { ar: 'ندى', en: 'Nada' },
    line: { ar: 'قصة حورية تضم القوام حتى الركبة ثم تنفتح على ذيل طويل.', en: 'A mermaid cut, close to the knee, then opening into a long train.' },
    colors: [IVORY, WHITE, CHAMPAGNE, BLUSH], fabric: 'crepe', trim: 'lace', train: true, thread: '#FFFFFF', veil: true,
  },
  {
    id: 'joori', collection: 'engagement', name: { ar: 'جوري', en: 'Joori' },
    line: { ar: 'أكتاف مكشوفة وتنورة تول واسعة بلون الورد.', en: 'Bare shoulders and a wide tulle skirt the color of roses.' },
    colors: [c('rose', 'وردي جوري', 'Rose', '#C65B74'), BLUSH, c('lilac', 'ليلكي', 'Lilac', '#B79BCB'), CHAMPAGNE],
    fabric: 'satin', trim: 'none', thread: '#FFFFFF', tulle: true,
  },
  {
    id: 'ghaim', collection: 'engagement', name: { ar: 'غيم', en: 'Ghaim' },
    line: { ar: 'طول ميدي وكسرات منفوشة، خفيف للرقص طوال السهرة.', en: 'Midi length and full pleats, light enough to dance in all night.' },
    colors: [c('cloud', 'أزرق غيم', 'Cloud blue', '#A9C4DE'), c('mint', 'نعناعي', 'Mint', '#A5D2BE'), c('butter', 'زبدي', 'Butter', '#F1DC9C'), c('red', 'أحمر', 'Red', '#B3202C')],
    fabric: 'satin', trim: 'none', thread: '#FFFFFF',
  },
  {
    id: 'canaan', collection: 'henna', name: { ar: 'كنعان', en: 'Canaan' },
    line: { ar: 'تصميم معاصر بغرزة الصليب على الصدر والذيل والأكمام، لليلة الحنّاء.', en: 'A modern design in cross-stitch on the chest, hem and sleeves, for henna night.' },
    colors: [c('black', 'أسود', 'Black', '#1C1A1E'), c('wine', 'نبيتي', 'Wine', '#5E1426'), c('white', 'أبيض', 'White', '#F2EEE6'), c('indigo', 'نيلي', 'Indigo', '#22305E')],
    fabric: 'crepe', trim: 'tatreez', thread: '#C2202E',
  },
  {
    id: 'henna', collection: 'henna', name: { ar: 'زيتونة', en: 'Zaytouna' },
    line: { ar: 'قفطان مخمل بأكمام طويلة وخيوط ذهبية.', en: 'A velvet kaftan with long sleeves and gold thread.' },
    colors: [c('olive', 'زيتي', 'Olive', '#3F4A22'), c('emerald', 'زمردي', 'Emerald', '#0D4D3B'), c('wine', 'نبيتي', 'Wine', '#5E1426'), c('brown', 'بني حنّاء', 'Henna brown', '#6B2E17')],
    fabric: 'velvet', trim: 'lace', train: true, thread: '#E2B655',
  },
  {
    id: 'layl', collection: 'evening', name: { ar: 'ليل', en: 'Layl' },
    line: { ar: 'ساتان سائل برقبة منسدلة وظهر مفتوح.', en: 'Liquid satin with a cowl neck and an open back.' },
    colors: [c('midnight', 'كحلي', 'Midnight', '#16234A'), c('emerald', 'زمردي', 'Emerald', '#0D4D3B'), c('silver', 'فضي', 'Silver', '#BFC4CC'), c('wine', 'نبيتي', 'Wine', '#5E1426')],
    fabric: 'satin', trim: 'none', train: true, thread: '#FFFFFF',
  },
  {
    id: 'toot', collection: 'evening', name: { ar: 'توت', en: 'Toot' },
    line: { ar: 'مخمل بقصة حورية وأكتاف ملفوفة.', en: 'Velvet in a mermaid cut with wrapped shoulders.' },
    colors: [c('berry', 'توتي', 'Berry', '#6E1440'), c('black', 'أسود', 'Black', '#1C1A1E'), c('emerald', 'زمردي', 'Emerald', '#0D4D3B'), c('rust', 'نحاسي', 'Copper', '#8E3E1E')],
    fabric: 'velvet', trim: 'none', train: true, thread: '#FFFFFF',
  },
  ...CITY_GOWNS,
];

export const FABRICS: { id: FabricId; name: Bi }[] = [
  { id: 'satin', name: { ar: 'ساتان', en: 'Satin' } },
  { id: 'crepe', name: { ar: 'كريب', en: 'Crepe' } },
  { id: 'velvet', name: { ar: 'مخمل', en: 'Velvet' } },
];

const en = {
  brand: 'Etlala', title: 'Etlala: wedding and evening gowns in 3D',
  collections: 'Collections', saved: 'My picks', switchLang: 'العربية',
  liftTrain: 'Lift train', lowerTrain: 'Lower train', liftVeil: 'Lift veil', lowerVeil: 'Lower veil', liftHint: 'Drag the gown to turn it, or lift its train by hand',
  open: 'See it up close', next: 'Next gown', previous: 'Previous gown', spinHint: 'Drag the gown to turn it',
  back: 'All gowns', color: 'Color', fabric: 'Fabric', veil: 'Veil', veilOn: 'With veil', veilOff: 'Without',
  save: 'Save to my picks', unsave: 'Remove from my picks', share: 'Share this gown', copied: 'Link copied. Paste it in any chat.', book: 'Book a fitting', price: 'Price',
  close: 'Close', remove: 'Remove',
  bookTitle: 'Book a fitting', bookFor: '{gown}, in {details}', name: 'Your name', phone: 'Phone or WhatsApp', country: 'Country', date: 'Date of your event', optional: 'optional',
  send: 'Send request', sending: 'Sending', sent: 'Your request has arrived', sentBody: 'We will call you on the number you gave to agree on a time.',
  privacy: 'We use your number only to arrange this fitting.',
  nameError: 'Enter your name', phoneError: 'Enter a phone number with 7 digits or more', sendError: 'The request was not sent. Check your connection and try again.',
  rateError: 'Too many requests in a short time. Wait a minute and try again.',
  cityDress: 'traditional dress', cloth: 'Cloth', cut: 'Cut', embroidery: 'Embroidery', motifs: 'Motifs', sources: 'Sources', more: 'More about this dress', cities: 'Cities',
  drawn: 'A digital drawing after this piece, not a stitch-for-stitch copy. The back follows the written description, because the museum publishes the front.',
  drawnPlain: 'A digital drawing after this piece, not a stitch-for-stitch copy.',
  loading: 'Preparing the gowns', noWebgl: 'This browser cannot show 3D. You can still choose a gown and book a fitting.', loadError: 'This gown did not load. Check your connection and reload the page.',
};
const ar: typeof en = {
  brand: 'إطلالة', title: 'إطلالة: فساتين أفراح وسهرة ثلاثية الأبعاد',
  collections: 'المجموعات', saved: 'اختياراتي', switchLang: 'English',
  liftTrain: 'ارفعي الذيل', lowerTrain: 'أنزلي الذيل', liftVeil: 'ارفعي الطرحة', lowerVeil: 'أنزلي الطرحة', liftHint: 'اسحبي الفستان ليدور، أو ارفعي ذيله بيدك',
  open: 'شاهديه عن قرب', next: 'الفستان التالي', previous: 'الفستان السابق', spinHint: 'اسحبي الفستان ليدور',
  back: 'كل الفساتين', color: 'اللون', fabric: 'القماش', veil: 'الطرحة', veilOn: 'مع طرحة', veilOff: 'بدون',
  save: 'احفظيه في اختياراتي', unsave: 'أزيليه من اختياراتي', share: 'شاركي الفستان', copied: 'نُسخ الرابط. ألصقيه في أي محادثة.', book: 'احجزي موعد قياس', price: 'السعر',
  close: 'إغلاق', remove: 'إزالة',
  bookTitle: 'احجزي موعد قياس', bookFor: '{gown}، {details}', name: 'اسمك', phone: 'رقم الهاتف أو واتساب', country: 'الدولة', date: 'تاريخ المناسبة', optional: 'اختياري',
  send: 'أرسلي الطلب', sending: 'جارٍ الإرسال', sent: 'وصلنا طلبك', sentBody: 'سنتصل بك على الرقم الذي كتبته لنتفق على الموعد.',
  privacy: 'نستخدم رقمك لترتيب هذا الموعد فقط.',
  nameError: 'اكتبي اسمك', phoneError: 'اكتبي رقم هاتف من 7 أرقام على الأقل', sendError: 'لم يُرسل الطلب. تحققي من الاتصال وحاولي مجددًا.',
  rateError: 'طلبات كثيرة في وقت قصير. انتظري دقيقة ثم حاولي مجددًا.',
  cityDress: 'ثوب تقليدي', cloth: 'القماش', cut: 'القصّة', embroidery: 'التطريز', motifs: 'الوحدات', sources: 'المصادر', more: 'المزيد عن الثوب', cities: 'المدن',
  drawn: 'رسم رقمي عن هذه القطعة، وليس نسخة غرزة بغرزة. الظهر مرسوم من الوصف المكتوب لأن المتحف ينشر صورة الأمام.',
  drawnPlain: 'رسم رقمي عن هذه القطعة، وليس نسخة غرزة بغرزة.',
  loading: 'نجهّز الفساتين', noWebgl: 'هذا المتصفح لا يعرض المجسّمات. يمكنك اختيار فستان وحجز موعد قياس.', loadError: 'لم يُحمَّل هذا الفستان. تحققي من الاتصال وأعيدي تحميل الصفحة.',
};
export const TEXT = { ar, en };
export type TextKey = keyof typeof en;
