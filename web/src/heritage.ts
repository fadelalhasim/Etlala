import type { Bi, Gown } from './data';

/**
 * City dresses. Nothing goes in here on one source alone: each entry follows one
 * identified piece, and a second independent source agrees on what marks the dress.
 * Places that could not be confirmed that way are left out on purpose.
 */

export interface City {
  /** Garment cut in web/public/models, from web/tools/make_thobes.py. */
  cut: 'thobe' | 'slim' | 'belted' | 'jericho' | 'coat';
  sleeve: 'narrow' | 'winged' | 'long' | 'short';
  cloth: Bi;
  shape: Bi;
  work: Bi;
  motifs: Bi;
  /** The piece the drawing follows. */
  piece: { label: Bi; url: string };
  also: { label: Bi; url: string };
}

const museum = (slug: string, number: string, date: string, about = true) => ({
  label: {
    ar: `المتحف الفلسطيني، القطعة ${number}، ${about ? 'نحو ' : ''}${date}`,
    en: `The Palestinian Museum, object ${number}, ${about ? 'c. ' : ''}${date}`,
  },
  url: `https://hub.catalogit.app/the-palestinian-museum/folder/entry/${encodeURIComponent(slug)}`,
});
const chicago = (page: string, piece = '') => ({
  label: {
    ar: `كتالوج «Embroidering Identities»، معهد دراسة الحضارات القديمة، شيكاغو، ص ${page}${piece && `، ${piece}`}`,
    en: `Embroidering Identities, ISAC, University of Chicago, p. ${page}${piece && `, ${piece}`}`,
  },
  url: 'https://isac.uchicago.edu/sites/default/files/uploads/shared/docs/oimp25.pdf',
});
const foundation = (page: string, ar: string, en: string) => ({
  label: { ar: `مؤسسة التراث الفلسطيني: ${ar}`, en: `Palestinian Heritage Foundation: ${en}` },
  url: `https://palestineheritage.org/tc-${page}/`,
});
const TIRAZ = {
  label: { ar: 'مركز طراز، بيت وداد قعوار للثوب العربي', en: 'Tiraz, Widad Kawar Home for Arab Dress' },
  url: 'https://artsandculture.google.com/story/aQUBtwXxH-DhKQ',
};

export const CITIES: Record<string, City> = {
  gaza: {
    cut: 'thobe', sleeve: 'narrow',
    cloth: { ar: 'قطن مجدلاوي كحلي بأشرطة فوشية، منسوج على النول في المجدل', en: 'Navy Majdalawi cotton with fuchsia bands, woven on the looms of al-Majdal' },
    shape: { ar: 'مستقيم بأكمام ضيقة لا تطريز عليها', en: 'Straight, with narrow sleeves left unembroidered' },
    work: { ar: 'قبّة كثيفة بالوردي والبني والأزرق، وعرقان متوازيان على البدن', en: 'A dense chest panel in pink, brown and blue, and two parallel bands down the body' },
    motifs: { ar: 'السرو، الريش، أشكال هندسية ونباتية', en: 'Cypress, feathers, geometric and plant shapes' },
    piece: museum('ثوب-غزة', '0002.01.0035', '1940'), also: chicago('21-22'),
  },
  majdal: {
    cut: 'thobe', sleeve: 'narrow',
    cloth: { ar: 'قطن داكن', en: 'Dark cotton' },
    shape: { ar: 'أكمام ضيقة مطرّزة، وبدن أمامي خالٍ من التطريز', en: 'Narrow embroidered sleeves, and a front skirt left plain' },
    work: { ar: 'قبّة مثلّثة بالوردي والفوشي، وتطريز كثيف أسفل الظهر وعلى البنايق', en: 'A triangular chest panel in pink and fuchsia, with dense work on the lower back and side gores' },
    motifs: { ar: 'السرو، الجبال، الساعة', en: 'Cypress, mountains, watches' },
    piece: museum('ثوب-المجدل', '0002.01.0038', '1920-1930'), also: foundation('gaza', 'الساحل الجنوبي', 'the southern coast'),
  },
  isdud: {
    cut: 'slim', sleeve: 'narrow',
    cloth: { ar: 'كتّان يدوي أسود مصبوغ بالنيلة', en: 'Handmade black linen dyed with indigo' },
    shape: { ar: 'قصّة نحيلة تُلبس بلا حزام', en: 'A slim cut, worn without a belt' },
    work: { ar: 'قبّة مثلّثة من مربعات متدرجة كالقلادة، بالأحمر والوردي مع الأصفر والأزرق', en: 'A triangular chest of stepped squares like a necklace, in red and pink with yellow and blue' },
    motifs: { ar: 'السرو، الجبال، المناجل', en: 'Cypress, mountains, sickles' },
    piece: museum('ثوب-عروس-اسدود', '0002.01.0036', '1920-1930'), also: TIRAZ,
  },
  dajan: {
    cut: 'thobe', sleeve: 'narrow',
    cloth: { ar: 'كتّان سكّري اللون', en: 'Natural beige linen' },
    shape: { ar: 'ثوب عروس بأكمام كثيفة التطريز', en: 'A bridal dress with densely embroidered sleeves' },
    work: { ar: 'حرير أحمر على القبّة والبنايق وأسفل الظهر، وبدن أمامي خفيف', en: 'Red silk on the chest, gores and lower back, with a lighter front' },
    motifs: { ar: 'نجمة بيت لحم، الريش، الورد، السرو، الجبال', en: 'Star of Bethlehem, feathers, roses, cypress, mountains' },
    piece: museum('ثوب-عروس-بيت-دجن', '0002.01.0086', '1940-1950'), also: foundation('jaffa', 'منطقة يافا', 'the Jaffa region'),
  },
  ramla: {
    cut: 'thobe', sleeve: 'narrow',
    cloth: { ar: 'كتّان بيج، وأكتاف من قماش القمباز العثماني مع حرير هرمزي أخضر وبرتقالي', en: 'Beige linen, with shoulders of Ottoman qumbaz cloth and green and orange heremzi silk' },
    shape: { ar: 'أكمام ضيقة مطرّزة، وهو ثوب للحياة اليومية', en: 'Narrow embroidered sleeves, made as an everyday dress' },
    work: { ar: 'حرير أحمر كثيف على البنايق وأسفل الظهر، وعرقان خفيفان على البدن الأمامي', en: 'Dense red silk on the gores and lower back, with two light bands down the front' },
    motifs: { ar: 'السرو، الريش، المراوح، خيمة الباشا، السنابل، النخل العالي', en: 'Cypress, feathers, fans, the pasha’s tent, wheat ears, tall palms' },
    piece: museum('ثوب-بيت-نبالا', '0002.01.0001', '1920-1930'), also: foundation('lydda', 'منطقة اللد والرملة', 'the Lydda and Ramleh region'),
  },
  quds: {
    cut: 'thobe', sleeve: 'winged',
    cloth: { ar: 'غباني: قطن سوري مطرّز بالحرير الذهبي، مع حرير هرمزي أحمر وبرتقالي', en: 'Ghabani: Syrian cotton worked in gold silk, with red and orange heremzi silk' },
    shape: { ar: 'أكمام مُردّنة طويلة مثلّثة', en: 'Long triangular winged sleeves' },
    work: { ar: 'قصب مذهّب وحرير أحمر بقطبة التحريرة، وشريط مخمل بنفسجي فوق القبّة', en: 'Gilded cord and red silk in tahriri couching, with a purple velvet strip above the chest' },
    motifs: { ar: 'الساعة، المناجل، العصفور', en: 'Watches, sickles, birds' },
    piece: museum('ثوب-ملق-غباني', '0002.01.0009', '1920-1930'), also: chicago('22-23'),
  },
  ramallah: {
    cut: 'belted', sleeve: 'long',
    cloth: { ar: 'كتّان «رومي» أبيض منسوج باليد، ومنه الأسود للشتاء والمناسبات', en: 'Handwoven white “rumi” linen, with black for winter and occasions' },
    shape: { ar: 'أكمام مُردّنة وحزام من الأطلس الخمري والأصفر', en: 'Winged sleeves and a sash of burgundy and yellow atlas silk' },
    work: { ar: 'غرزة صليب بالحرير الخمري، على الكم من أعلاه وإسورته فقط', en: 'Cross-stitch in wine-red silk, only on the upper part and cuff of the sleeve' },
    motifs: { ar: 'القوس على القبّة، والنخل العالي أسفل الظهر، والنجوم والسرو والريش', en: 'The arch on the chest, tall palms on the lower back, stars, cypress and feathers' },
    piece: chicago('23-25', 'OIM A35635A'), also: TIRAZ,
  },
  bethlehem: {
    cut: 'thobe', sleeve: 'winged',
    cloth: { ar: 'الملك: حرير وكتّان مخطّط، ببنايق من التفتا', en: 'Malak: striped silk and linen, with taffeta gores' },
    shape: { ar: 'ثوب العروس، بأكمام مُردّنة طويلة', en: 'The bridal dress, with long winged sleeves' },
    work: { ar: 'تحريرة بالحرير وخيوط القصب الذهبية والفضية على القبّة والأكمام والبنايق', en: 'Tahriri couching in silk, gold and silver cord on the chest, sleeves and gores' },
    motifs: { ar: 'الساعات، المزهرية، السبَل', en: 'Watches, vase, ears of wheat' },
    piece: chicago('26-28', 'OIM A35640A'), also: TIRAZ,
  },
  khalil: {
    cut: 'thobe', sleeve: 'winged',
    cloth: { ar: 'قطن وكتّان بصبغة النيلة', en: 'Cotton and linen dyed with indigo' },
    shape: { ar: 'أكمام مُردّنة بلا تطريز، وياقة برتقالية', en: 'Winged sleeves left plain, with an orange collar' },
    work: { ar: 'حرير أحمر بغرزة الصليب على القبّة والبنايق، والظهر أكثف من الأمام', en: 'Red silk cross-stitch on the chest and gores, heavier on the back than the front' },
    motifs: { ar: 'ورق العنب، المناجل، أشكال هندسية', en: 'Grape leaves, sickles, geometric shapes' },
    piece: museum('ثوب-جنوب-الخليل', '0002.01.0093', '1940', false), also: foundation('hebron', 'منطقة الخليل', 'the Hebron region'),
  },
  beersheba: {
    cut: 'thobe', sleeve: 'long',
    cloth: { ar: 'قطن وكتّان أسود', en: 'Black cotton and linen' },
    shape: { ar: 'ثوب بدوي واسع بأكمام مُردّنة مدبّبة', en: 'A wide Bedouin dress with pointed winged sleeves' },
    work: { ar: 'أشكال هندسية كثيفة بالأحمر مع الأزرق والأصفر والأخضر، وذيل محشوّ بقطبة الحشي', en: 'Dense geometry in red with blue, yellow and green, and a hem filled with tihshaya stitch' },
    motifs: { ar: 'نجوم وسرو ونخل بأشكال هندسية', en: 'Stars, cypress and palms in geometric form' },
    piece: museum('ثوب-بدوي-1', '0002.01.0072', '1930-1940'), also: chicago('31-32'),
  },
  jericho: {
    cut: 'jericho', sleeve: 'long',
    cloth: { ar: 'قماش أسود', en: 'Black cloth' },
    shape: { ar: 'طوله يصل إلى ثلاثة أضعاف قامة صاحبته، يُرفع بالحزام ويُثنى فوقه طبقات، وأكمامه طويلة مدبّبة', en: 'Up to three times the wearer’s height, drawn up by a belt and folded over it in layers, with long pointed sleeves' },
    work: { ar: 'خيوط رفيعة حول الفتحة وعلى طول الدرزات في القطعة المعروضة', en: 'Fine lines around the opening and along the seams, as on the piece shown' },
    motifs: { ar: 'القطعة المعروضة شبه خالية منها، وتُذكر لأثواب المنطقة معيّنات ونجوم وأغصان', en: 'Almost none on the piece shown. Diamonds, stars and branches are recorded for dresses of the area' },
    piece: chicago('29', 'OIM A35636A'),
    also: foundation('naqab', 'أثواب التلال شرق بيت لحم', 'dresses of the hills east of Bethlehem'),
  },
  nablus: {
    cut: 'coat', sleeve: 'short',
    cloth: { ar: 'حرير أخضر مقلّم بالأصفر، مبطّن بالكتّان', en: 'Green silk striped with yellow, lined with linen' },
    shape: { ar: 'جلّاية مفتوحة بأكمام قصيرة، تحتها ثوب أبيض تتدلى أكمامه المُردّنة', en: 'An open jillaye with short sleeves, over a white dress whose winged sleeves hang out' },
    work: { ar: 'تطريز قليل، فالجمال في ألوان القماش المقلّم', en: 'Very little embroidery: the striped cloth does the work' },
    motifs: { ar: 'لا وحدات تطريز بارزة', en: 'No prominent motifs' },
    piece: museum('جل-اية-1', '0002.01.0032', '1920-1930'), also: foundation('north-palestine', 'شمال فلسطين', 'northern Palestine'),
  },
  jalil: {
    cut: 'coat', sleeve: 'narrow',
    cloth: { ar: 'كتّان أسود', en: 'Black linen' },
    shape: { ar: 'جلّاية مفتوحة من الصدر إلى الذيل، بأهداب ملوّنة على أطرافها', en: 'A jillaye open from chest to hem, edged with colored tassels' },
    work: { ar: 'حرير أحمر وبرتقالي، وقبّة هندسية بأزرار بيضاء', en: 'Red and orange silk, and a geometric chest panel with white buttons' },
    motifs: { ar: 'الريش، المناجل، التشريفة المعرّجة', en: 'Feathers, sickles, zigzag tashrifeh' },
    piece: museum('جل-اية', '0002.01.0028', '1920-1930'), also: foundation('north-palestine', 'شمال فلسطين', 'northern Palestine'),
  },
};

const city = (id: string, ar: string, en: string, lineAr: string, lineEn: string, hex: string): Gown => ({
  id: `thobe-${id}`, collection: 'heritage', city: id, name: { ar, en }, line: { ar: lineAr, en: lineEn },
  colors: [{ id: 'original', name: { ar: 'ألوانه الأصلية', en: 'Its original colors' }, hex }], fabric: 'crepe', trim: 'none', thread: '#ffffff',
});

/** From the coast inland, then south and north. */
export const CITY_GOWNS: Gown[] = [
  city('gaza', 'غزة', 'Gaza', 'أشرطة فوشية على قماش كحلي نُسج في المجدل.', 'Fuchsia bands on navy cloth woven in al-Majdal.', '#A5187C'),
  city('majdal', 'المجدل', 'Al-Majdal', 'قبّة مثلّثة كالقلادة، من بلدة النسّاجين.', 'A triangular chest like a necklace, from the weavers’ town.', '#B3215F'),
  city('isdud', 'أسدود', 'Isdud', 'مربعات متدرجة يتدلى منها السرو، بقصّة نحيلة بلا حزام.', 'Stepped squares with hanging cypress, in a slim cut without a belt.', '#9C1D30'),
  city('dajan', 'بيت دجن', 'Beit Dajan', 'ثوب عروس من قضاء يافا، كتّان سكّري وحرير أحمر.', 'A bridal dress from the Jaffa district, beige linen and red silk.', '#EFE6D3'),
  city('ramla', 'الرملة', 'Ramla', 'ثوب بيت نبالا، كتّان بيج وأكتاف من حرير ملوّن.', 'The dress of Beit Nabala: beige linen with colored silk shoulders.', '#86172F'),
  city('quds', 'القدس', 'Jerusalem', 'غباني ذهبي وقصب مذهّب بقطبة التحريرة.', 'Golden ghabani and gilded cord in tahriri stitch.', '#D3A34D'),
  city('ramallah', 'رام الله', 'Ramallah', 'كتّان أبيض وغرز خمرية، والنخل العالي أسفل الظهر.', 'White linen and wine-red stitches, with tall palms on the lower back.', '#F0E9DA'),
  city('bethlehem', 'بيت لحم', 'Bethlehem', 'ثوب الملك، الثوب الذي طلبته عرائس من أنحاء فلسطين.', 'The malak, the dress brides across Palestine asked for.', '#D9662B'),
  city('khalil', 'الخليل', 'Hebron', 'نيلة زرقاء وحرير أحمر وأكمام واسعة.', 'Blue indigo, red silk and wide sleeves.', '#35516B'),
  city('beersheba', 'بئر السبع', 'Beersheba', 'ثوب بدوي أسود تملؤه هندسة حمراء.', 'A black Bedouin dress filled with red geometry.', '#A01D33'),
  city('jericho', 'أريحا', 'Jericho', 'ثوب أطول من صاحبته بكثير، يُثنى على نفسه طبقات.', 'Cut far longer than its wearer, and folded over itself in layers.', '#15151A'),
  city('nablus', 'نابلس', 'Nablus', 'جلّاية من منطقتي نابلس وطولكرم، حرير أخضر مقلّم فوق ثوب أبيض.', 'A jillaye from the Nablus and Tulkarm districts, striped green silk over a white dress.', '#3F7D35'),
  city('jalil', 'الجليل', 'Galilee', 'جلّاية سوداء مفتوحة بأغصان ملوّنة.', 'An open black jillaye with colored branches.', '#DA7A2E'),
];
