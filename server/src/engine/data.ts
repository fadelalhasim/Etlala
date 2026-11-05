/**
 * The styling knowledge behind the recommendations. Everything a stylist might
 * want to tune is here as plain data, separate from the scoring code.
 */

export interface Bi {
  ar: string;
  en: string;
}

export const SECTIONS = ['women', 'men'] as const;
export type Section = (typeof SECTIONS)[number];

export const UNDERTONES = ['warm', 'cool', 'neutral'] as const;
export type Undertone = (typeof UNDERTONES)[number];

export const CATEGORIES = [
  'dress', 'abaya', 'top', 'bottom', 'suit', 'thobe', 'outerwear',
  'shoes', 'bag', 'accessory', 'headwear',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const SILHOUETTES = [
  'a_line', 'wrap', 'fitted', 'straight', 'empire', 'flowy', 'structured',
  'oversized', 'high_waist', 'wide_leg', 'tapered', 'slim',
] as const;
export type Silhouette = (typeof SILHOUETTES)[number];

export const LENGTHS = ['short', 'regular', 'midi', 'maxi'] as const;
export type Length = (typeof LENGTHS)[number];

// Colors -------------------------------------------------------------------

export interface ColorInfo extends Bi {
  hex: string;
  /** Hue on the color wheel. Neutrals have none and go with everything. */
  hue: number | null;
}

export const COLORS = {
  black: { ar: 'الأسود', en: 'black', hex: '#1B1B1D', hue: null },
  white: { ar: 'الأبيض', en: 'white', hex: '#FBFAF7', hue: null },
  ivory: { ar: 'العاجي', en: 'ivory', hex: '#F1E9D8', hue: null },
  beige: { ar: 'البيج', en: 'beige', hex: '#D9C7AC', hue: null },
  camel: { ar: 'الجملي', en: 'camel', hex: '#B98A55', hue: null },
  brown: { ar: 'البني', en: 'brown', hex: '#5F4230', hue: null },
  gray: { ar: 'الرمادي', en: 'gray', hex: '#8E9094', hue: null },
  navy: { ar: 'الكحلي', en: 'navy', hex: '#1E2C4F', hue: null },
  gold: { ar: 'الذهبي', en: 'gold', hex: '#C6A052', hue: null },
  silver: { ar: 'الفضي', en: 'silver', hex: '#C3C7CC', hue: null },
  red: { ar: 'الأحمر', en: 'red', hex: '#B3202C', hue: 355 },
  burgundy: { ar: 'العنابي', en: 'burgundy', hex: '#6D1F32', hue: 345 },
  rust: { ar: 'الصدئي', en: 'rust', hex: '#A5502A', hue: 20 },
  coral: { ar: 'المرجاني', en: 'coral', hex: '#E5735C', hue: 10 },
  orange: { ar: 'البرتقالي', en: 'orange', hex: '#DE7A22', hue: 30 },
  mustard: { ar: 'الخردلي', en: 'mustard', hex: '#C99A1E', hue: 45 },
  olive: { ar: 'الزيتي', en: 'olive', hex: '#6B6B32', hue: 60 },
  green: { ar: 'الزمردي', en: 'emerald', hex: '#17694F', hue: 160 },
  mint: { ar: 'النعناعي', en: 'mint', hex: '#A9DCC8', hue: 155 },
  teal: { ar: 'التركوازي الداكن', en: 'teal', hex: '#17697A', hue: 190 },
  sky: { ar: 'السماوي', en: 'sky blue', hex: '#9CC7E6', hue: 205 },
  blue: { ar: 'الأزرق', en: 'blue', hex: '#2A58B4', hue: 220 },
  lavender: { ar: 'الخزامي', en: 'lavender', hex: '#BBAEDD', hue: 260 },
  purple: { ar: 'البنفسجي', en: 'purple', hex: '#5A2E86', hue: 275 },
  pink: { ar: 'الوردي', en: 'pink', hex: '#D0497F', hue: 335 },
  blush: { ar: 'الوردي الهادئ', en: 'blush', hex: '#EAC6C1', hue: 8 },
} as const satisfies Record<string, ColorInfo>;

export type ColorKey = keyof typeof COLORS;
export const COLOR_KEYS = Object.keys(COLORS) as ColorKey[];

// Skin ---------------------------------------------------------------------

/** Depth 1-2 light, 3-4 medium, 5-6 deep. */
export type DepthGroup = 'light' | 'medium' | 'deep';
export const depthGroup = (depth: number): DepthGroup => (depth <= 2 ? 'light' : depth <= 4 ? 'medium' : 'deep');

export interface Palette {
  best: ColorKey[];
  good: ColorKey[];
  avoid: ColorKey[];
}

export const PALETTES: Record<`${DepthGroup}_${Undertone}`, Palette> = {
  light_warm: {
    best: ['ivory', 'camel', 'coral', 'teal', 'olive', 'blush'],
    good: ['beige', 'rust', 'mustard', 'green', 'gold', 'navy', 'brown'],
    avoid: ['black', 'silver', 'lavender'],
  },
  medium_warm: {
    best: ['olive', 'rust', 'mustard', 'teal', 'ivory', 'camel'],
    good: ['burgundy', 'green', 'coral', 'brown', 'gold', 'orange', 'navy'],
    avoid: ['silver', 'lavender', 'mint'],
  },
  deep_warm: {
    best: ['mustard', 'orange', 'green', 'ivory', 'gold', 'burgundy'],
    good: ['rust', 'coral', 'teal', 'white', 'camel', 'red'],
    avoid: ['brown', 'gray', 'lavender'],
  },
  light_cool: {
    best: ['navy', 'lavender', 'blush', 'sky', 'burgundy', 'silver'],
    good: ['gray', 'mint', 'blue', 'pink', 'purple', 'white'],
    avoid: ['orange', 'mustard', 'rust'],
  },
  medium_cool: {
    best: ['green', 'navy', 'purple', 'pink', 'white', 'burgundy'],
    good: ['blue', 'teal', 'gray', 'silver', 'lavender', 'red'],
    avoid: ['orange', 'mustard', 'beige'],
  },
  deep_cool: {
    best: ['blue', 'purple', 'green', 'white', 'silver', 'pink'],
    good: ['red', 'navy', 'lavender', 'teal', 'mint', 'black'],
    avoid: ['brown', 'beige', 'rust'],
  },
  light_neutral: {
    best: ['navy', 'blush', 'teal', 'ivory', 'burgundy', 'green'],
    good: ['camel', 'gray', 'sky', 'coral', 'lavender', 'gold', 'silver', 'white'],
    avoid: ['orange'],
  },
  medium_neutral: {
    best: ['teal', 'burgundy', 'green', 'ivory', 'navy', 'coral'],
    good: ['olive', 'purple', 'camel', 'white', 'pink', 'gold', 'silver', 'blue'],
    avoid: ['beige'],
  },
  deep_neutral: {
    best: ['green', 'white', 'burgundy', 'blue', 'gold', 'purple'],
    good: ['mustard', 'pink', 'teal', 'ivory', 'red', 'orange', 'silver'],
    avoid: ['brown'],
  },
};

export const UNDERTONE_NOTE: Record<Undertone, Bi> = {
  warm: {
    ar: 'تنسجم الدرجات الدافئة مع لون بشرتك وتمنحها إشراقة طبيعية',
    en: 'Warm shades echo your skin tone and give it a natural glow',
  },
  cool: {
    ar: 'تنسجم الدرجات الباردة مع لون بشرتك وتبرز صفاءها',
    en: 'Cool shades sit beautifully with your skin tone and bring out its clarity',
  },
  neutral: {
    ar: 'لون بشرتك المتوازن يحمل الدرجات الدافئة والباردة معًا',
    en: 'Your balanced skin tone carries both warm and cool shades',
  },
};

// Body ---------------------------------------------------------------------

export interface BodyRule {
  prefer: Silhouette[];
  avoid: Silhouette[];
  tip: Bi;
}

export const BODY_SHAPES: Record<Section, string[]> = {
  women: ['hourglass', 'pear', 'apple', 'rectangle', 'inverted_triangle'],
  men: ['rectangle', 'inverted_triangle', 'triangle', 'oval', 'athletic'],
};

export const BODY_RULES: Record<string, BodyRule> = {
  hourglass: {
    prefer: ['wrap', 'fitted', 'high_waist', 'a_line'],
    avoid: ['oversized'],
    tip: { ar: 'قصة تحدد الخصر وتبرز تناسق جسمك', en: 'A cut that defines the waist and follows your natural balance' },
  },
  pear: {
    prefer: ['a_line', 'wide_leg', 'empire', 'structured'],
    avoid: ['slim', 'fitted'],
    tip: { ar: 'قصة تنساب عند الوركين وتعطي حضورًا للجزء العلوي', en: 'A cut that skims the hips and adds presence up top' },
  },
  apple: {
    prefer: ['empire', 'a_line', 'wrap', 'flowy'],
    avoid: ['fitted', 'slim'],
    tip: { ar: 'قصة انسيابية تطيل الخط الأمامي وتريح منطقة الوسط', en: 'A fluid cut that lengthens the front line and eases around the middle' },
  },
  rectangle: {
    prefer: ['wrap', 'structured', 'a_line', 'high_waist'],
    avoid: ['straight'],
    tip: { ar: 'قصة ترسم الخصر وتضيف انحناءات ناعمة', en: 'A cut that shapes the waist and adds soft curves' },
  },
  inverted_triangle: {
    prefer: ['a_line', 'wide_leg', 'flowy', 'high_waist'],
    avoid: ['structured'],
    tip: { ar: 'قصة تعطي اتساعًا للجزء السفلي وتوازن عرض الكتفين', en: 'A cut that adds volume below and balances the shoulders' },
  },
  triangle: {
    prefer: ['structured', 'straight', 'tapered'],
    avoid: ['slim'],
    tip: { ar: 'قصة مهيكلة تعطي الكتفين حضورًا وتوازن الجسم', en: 'A structured cut that builds the shoulders and balances the frame' },
  },
  oval: {
    prefer: ['straight', 'structured', 'tapered'],
    avoid: ['slim', 'fitted'],
    tip: { ar: 'خطوط مستقيمة ومهيكلة تعطي مظهرًا أنيقًا ومريحًا', en: 'Clean, structured lines that look sharp and feel comfortable' },
  },
  athletic: {
    prefer: ['tapered', 'slim', 'fitted', 'structured'],
    avoid: ['oversized'],
    tip: { ar: 'قصة متناسقة تتبع خطوط جسمك دون ضيق', en: 'A tailored cut that follows your build without tightness' },
  },
};

export type HeightBand = 'petite' | 'average' | 'tall';

export const heightBand = (section: Section, cm: number): HeightBand => {
  const [low, high] = section === 'women' ? [158, 174] : [168, 186];
  return cm < low ? 'petite' : cm > high ? 'tall' : 'average';
};

export const HEIGHT_TIP: Record<HeightBand, Bi | null> = {
  petite: {
    ar: 'خطوط طولية متصلة تعطي انطباعًا بقامة أطول',
    en: 'Unbroken vertical lines give an impression of extra height',
  },
  average: null,
  tall: {
    ar: 'طولك يحمل القصات الطويلة والواسعة بأناقة',
    en: 'Your height carries long and wide cuts with ease',
  },
};

// Look structure -----------------------------------------------------------

export interface Slot {
  slot: string;
  category: Category;
  required: boolean;
  /** How visible the piece is. Pieces near the face matter most for skin tone. */
  weight: number;
  nearFace: boolean;
}

export interface Template {
  id: string;
  section: Section;
  slots: Slot[];
  /** Only offered when the customer asked for modest looks. */
  modestOnly?: boolean;
}

const slot = (name: string, category: Category, required: boolean, weight: number, nearFace = false): Slot => ({
  slot: name, category, required, weight, nearFace,
});

export const TEMPLATES: Template[] = [
  {
    id: 'women_dress',
    section: 'women',
    slots: [
      slot('main', 'dress', true, 3, true),
      slot('shoes', 'shoes', true, 1),
      slot('bag', 'bag', false, 1),
      slot('accessory', 'accessory', false, 0.7, true),
    ],
  },
  {
    id: 'women_separates',
    section: 'women',
    slots: [
      slot('top', 'top', true, 2, true),
      slot('bottom', 'bottom', true, 1.6),
      slot('shoes', 'shoes', true, 1),
      slot('bag', 'bag', false, 1),
      slot('accessory', 'accessory', false, 0.7, true),
      slot('layer', 'outerwear', false, 1.2, true),
    ],
  },
  {
    id: 'women_abaya',
    section: 'women',
    modestOnly: true,
    slots: [
      slot('main', 'abaya', true, 3, true),
      slot('headwear', 'headwear', false, 1, true),
      slot('shoes', 'shoes', true, 1),
      slot('bag', 'bag', false, 1),
      slot('accessory', 'accessory', false, 0.7),
    ],
  },
  {
    id: 'men_separates',
    section: 'men',
    slots: [
      slot('top', 'top', true, 2, true),
      slot('bottom', 'bottom', true, 1.6),
      slot('shoes', 'shoes', true, 1),
      slot('accessory', 'accessory', false, 0.7),
      slot('layer', 'outerwear', false, 1.2, true),
    ],
  },
  {
    id: 'men_suit',
    section: 'men',
    slots: [
      slot('main', 'suit', true, 3, true),
      slot('top', 'top', true, 1.2, true),
      slot('shoes', 'shoes', true, 1),
      slot('accessory', 'accessory', false, 0.7),
    ],
  },
  {
    id: 'men_thobe',
    section: 'men',
    slots: [
      slot('main', 'thobe', true, 3, true),
      slot('headwear', 'headwear', false, 1.2, true),
      slot('shoes', 'shoes', true, 1),
      slot('accessory', 'accessory', false, 0.7),
    ],
  },
];

/** Categories that must be modest when the customer asks for modest looks. */
export const MODEST_CATEGORIES: Category[] = ['dress', 'abaya', 'top', 'bottom', 'outerwear'];
