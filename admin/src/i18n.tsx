import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'ar' | 'en';

const en = {
  panel: 'Admin panel', overview: 'Overview', products: 'Products', import: 'Import', stores: 'Stores',
  occasions: 'Occasions', pricing: 'Pricing', customers: 'Customers', payments: 'Payments',
  signIn: 'Sign in', signOut: 'Sign out', email: 'Email', password: 'Password', switchLang: 'العربية',
  save: 'Save', cancel: 'Cancel', add: 'Add', edit: 'Edit', close: 'Close', search: 'Search', all: 'All',
  previous: 'Previous', next: 'Next', saved: 'Saved', loading: 'Loading…', noData: 'Nothing here yet', pageOf: 'Page {p} of {n}',
  reservations: 'Requests', reservationsHint: 'Sent from the website. Confirming a rental holds the piece for those days.',
  items: 'Stock', itemsHint: 'Each piece with pictures all the way round. It shows on the website once it has pictures.',
  shop: 'Shop details', shopHint: 'Shown on the website and used in WhatsApp messages.',
  addItem: 'Add a piece', editItem: 'Edit piece', kind: 'Category', item: 'Piece', size: 'Size', sizesHint: 'Separate them with commas',
  about: 'Description', rent: 'Rental price', sale: 'Sale price', deposit: 'Deposit', priceHint: 'Leave empty if not offered.',
  visibleOnSite: 'Show on the website', pictures: 'Pictures all the way round', framesCount: '{n} pictures', noPictures: 'No pictures yet',
  fromVideo: 'From a video', fromPhotos: 'From photos', making: 'Preparing pictures {n} of {m}…', uploading: 'Uploading…', reverse: 'Turns the wrong way',
  filmTips: 'Put the piece on a mannequin in front of a plain wall, in good light. Film one full circle around it slowly, or turn the mannequin on a turntable, keeping the phone at the same height.',
  savePictures: 'Save the pictures', deleteItem: 'Delete piece', confirmDeleteItem: 'Delete this piece and its pictures permanently?', saveFirst: 'Save the piece first, then add its pictures.',
  shopKind: 'Kind of shop', shopKindHint: 'Sets the first categories and requests. The shop can change them later.',
  sk_rental: 'Dress and suit rental', sk_clothing: 'Clothing', sk_kids: 'Kids', sk_cosmetics: 'Cosmetics', sk_other: 'Something else',
  look: 'Look of the website', logo: 'Logo', logoHint: 'A PNG picture. It is made smaller to fit.', chooseLogo: 'Choose a logo', removeLogo: 'Remove',
  brandColor: 'Main color', lettering: 'Style of the name', font_ruqaa: 'Ruqaa', font_naskh: 'Naskh', font_kufi: 'Kufi',
  tagline: 'Short line under the name', taglineHint: 'For example: Evening dresses in Nablus', preview: 'Preview',
  tooLight: 'This color is too light for white writing. Choose a darker one.',
  selling: 'What customers can ask for', mode_rent: 'Rent', mode_sell: 'Buy', mode_fit: 'Fitting appointment',
  categories: 'Categories', categoriesHint: 'One per line. Customers filter by them.', optionsLabel: 'Name of the options', optionsLabelHint: 'For example Sizes, Ages or Shades',
  ask_rent: 'Rental', ask_buy: 'Purchase', ask_fitting: 'Fitting', dates: 'Date',
  st_new: 'New', st_contacted: 'Contacted', st_confirmed: 'Confirmed', st_done: 'Done', st_cancelled: 'Cancelled',
  phone: 'Phone', note: 'Note', waiting: '{n} new', whatsapp: 'WhatsApp', whatsappHello: 'Hello {name}, this is {shop} about your request for {item}.',
  seeOnSite: 'See on the website', deleteRequest: 'Delete request', confirmDeleteRequest: 'Delete this request permanently?',
  shopName: 'Shop name', shopWhatsapp: 'WhatsApp number', shopWhatsappHint: 'With the country code, for example +970599123456. Customers message this number.',
  shopAddress: 'Address', shopCurrency: 'Currency', rentDays: 'Usual rental days',
  shops: 'Shops', shopsHint: 'Every shop on the platform, its account and subscription.', addShop: 'Add a shop', editShop: 'Edit shop',
  slug: 'Shop link', slugHint: 'English letters, digits and dashes. The shop\'s page is {url}', staffEmail: 'Shop sign-in email', staffPassword: 'Password',
  passwordHint: 'At least 10 characters. Send it to the shop privately.', paidUntil: 'Paid until', paidUntilHint: 'Empty means no end date.',
  shopActive: 'Shop is on', openShopPanel: 'Manage', pickShop: 'Choose a shop', allShops: 'All shops', resetPassword: 'New password for the shop',
  passwordSet: 'Password saved. Their old sessions are signed out.', shopOpen: 'Open', shopPaused: 'Paused', shopExpired: 'Unpaid', newRequests: '{n} new requests',
  itemsCount: '{n} pieces', siteLink: 'Your website', copyLink: 'Copy link', copied: 'Copied', shopEmail: 'Email for new requests', shopEmailHint: 'Optional. Requests also arrive here by email.',
  closedNotice: 'Your website is paused. Customers cannot send requests. Contact the platform to turn it back on.',
  yes: 'Yes', no: 'No', active: 'Active', hidden: 'Hidden', review: 'Needs review', name: 'Name', status: 'Status', date: 'Date',
  // Overview
  usersTotal: 'Customers', looksTotal: 'Looks created', clicksTotal: 'Clicks to stores', revenue: 'Revenue',
  thisWeek: '{n} this week', approxUsd: 'USD equivalent before store fees, {n} payments', looksDaily: 'Looks per day', clicksDaily: 'Store clicks per day',
  last14: 'Last 14 days', topOccasions: 'Most requested occasions', catalogHealth: 'Catalog',
  demoWarning: 'The catalog is fictional demo data. Remove it before launch.', removeDemo: 'Remove demo data',
  confirmDemo: 'This deletes all demo products and the looks built from them. Continue?',
  reviewWarning: '{n} products are waiting for review and are not being recommended.', openReview: 'Review now',
  mismatchWarning: '{n} payments did not match the expected amount. Check them with the gateway.',
  showData: 'Show the numbers', day: 'Day', count: 'Count',
  // Products
  addProduct: 'Add product', editProduct: 'Edit product', nameAr: 'Name (Arabic)', nameEn: 'Name (English)', brand: 'Brand',
  store: 'Store', section: 'Section', women: 'Women', men: 'Men', category: 'Category', price: 'Price', currency: 'Currency',
  color: 'Color', silhouette: 'Cut', length: 'Length', formality: 'Formality (1 casual, 5 formal)', modest: 'Modest',
  imageUrl: 'Image link', buyUrl: 'Buy link', source: 'Source', none: 'None', missing: 'Missing',
  selected: '{n} selected', approve: 'Approve', hide: 'Hide', setOccasions: 'Apply occasions',
  skippedProducts: '{n} could not be approved because a category or color is missing. Open them to finish.',
  // Import
  importTitle: 'Import products', importHint: 'Upload a CSV from a store. Google Merchant style files work as they are.',
  file: 'File', hideMissing: 'Hide this store\'s products that are not in the file', runImport: 'Import', importDone: 'Import finished',
  created: 'Added', updated: 'Updated', inReview: 'Need review', hiddenCount: 'Hidden', errors: 'Row errors', row: 'Row',
  history: 'Recent imports', downloadTemplate: 'Download a template', importNote: 'Products missing a category, color, section or occasion wait in review and are never recommended until approved. Re-importing refreshes prices and links and keeps your tags.',
  // Stores
  addStore: 'Add store', editStore: 'Edit store', website: 'Website', affiliate: 'Affiliate link template',
  affiliateHint: 'Optional. Use {url} or {encoded_url} where the product link goes.', feedUrl: 'Feed link (https)', syncNow: 'Sync feed',
  productsCount: 'Products', clicks: 'Clicks', demo: 'Demo',
  // Occasions
  addOccasion: 'Add occasion', occasionId: 'Code (English letters)', order: 'Order', occasionHint: 'Tag products with a new occasion before turning it on, or customers will get no looks for it.',
  // Pricing
  packs: 'Credit packs', credits: 'Credits', storeProduct: 'App Store / Play product id',
  currencies: 'Currencies', rate: 'USD value of 1 unit', rateHint: 'Used to convert product prices into each customer\'s currency.',
  freeCredits: 'Free looks for new accounts', gateway: 'Payment gateway',
  gatewayMock: 'Test mode: no real money moves', gatewayTap: 'Tap Payments',
  // Customers and payments
  looks: 'Looks', joined: 'Joined', grant: 'Change credits', grantPrompt: 'Credits to add (use a minus sign to remove)',
  amount: 'Amount', customer: 'Customer', reference: 'Gateway ref', deleted: 'Deleted account',
  paid: 'Paid', pending: 'Pending', failed: 'Failed', mismatch: 'Amount mismatch', refunded: 'Refunded', sandbox: 'Test',
  storeBillingOn: 'App Store and Google Play purchases are on. Their prices are set in App Store Connect and Play Console, not here. Prices below apply to web card payments.',
  storeBillingOff: 'Store purchases are off. Add the RevenueCat keys to the server settings before release.',
  storeProductHint: 'Must match the product id in both stores and in RevenueCat.',
};

const ar: typeof en = {
  panel: 'لوحة التحكم', overview: 'نظرة عامة', products: 'المنتجات', import: 'الاستيراد', stores: 'المتاجر',
  occasions: 'المناسبات', pricing: 'الأسعار', customers: 'العملاء', payments: 'المدفوعات',
  signIn: 'تسجيل الدخول', signOut: 'تسجيل الخروج', email: 'البريد الإلكتروني', password: 'كلمة المرور', switchLang: 'English',
  save: 'حفظ', cancel: 'إلغاء', add: 'إضافة', edit: 'تعديل', close: 'إغلاق', search: 'بحث', all: 'الكل',
  previous: 'السابق', next: 'التالي', saved: 'تم الحفظ', loading: 'جارٍ التحميل…', noData: 'لا توجد بيانات بعد', pageOf: 'صفحة {p} من {n}',
  reservations: 'الطلبات', reservationsHint: 'تصل من الموقع. تأكيد الإيجار يحجز القطعة في تلك الأيام فلا تُحجز مرتين.',
  items: 'البضاعة', itemsHint: 'كل قطعة بصورها من كل الجهات. تظهر في الموقع بعد إضافة صورها.',
  shop: 'بيانات المحل', shopHint: 'تظهر في الموقع وفي رسائل واتساب.',
  addItem: 'إضافة قطعة', editItem: 'تعديل القطعة', kind: 'النوع', item: 'القطعة', size: 'المقاس', sizesHint: 'افصل بينها بفواصل',
  about: 'الوصف', rent: 'سعر الإيجار', sale: 'سعر البيع', deposit: 'مبلغ التأمين', priceHint: 'اتركه فارغًا إن لم يكن متاحًا.',
  visibleOnSite: 'تظهر في الموقع', pictures: 'الصور من كل الجهات', framesCount: '{n} صورة', noPictures: 'لا صور بعد',
  fromVideo: 'من فيديو', fromPhotos: 'من صور', making: 'تجهيز الصور {n} من {m}…', uploading: 'جارٍ الرفع…', reverse: 'تدور بالاتجاه المعاكس',
  filmTips: 'ألبسي القطعة على مانيكان أمام حائط بلون واحد وإضاءة جيدة. صوّري لفّة واحدة كاملة حولها ببطء، أو دوّري المانيكان على قاعدة دوّارة، والجوال على الارتفاع نفسه.',
  savePictures: 'حفظ الصور', deleteItem: 'حذف القطعة', confirmDeleteItem: 'حذف هذه القطعة وصورها نهائيًا؟', saveFirst: 'احفظي القطعة أولًا ثم أضيفي صورها.',
  shopKind: 'نوع المحل', shopKindHint: 'يحدد الفئات والطلبات في البداية، ويستطيع المحل تغييرها لاحقًا.',
  sk_rental: 'تأجير فساتين وبدل', sk_clothing: 'ملابس', sk_kids: 'أطفال', sk_cosmetics: 'مستحضرات تجميل', sk_other: 'نوع آخر',
  look: 'شكل الموقع', logo: 'الشعار', logoHint: 'صورة PNG، وتُصغَّر تلقائيًا.', chooseLogo: 'اختيار شعار', removeLogo: 'إزالة',
  brandColor: 'اللون الأساسي', lettering: 'شكل خط الاسم', font_ruqaa: 'رقعة', font_naskh: 'نسخ', font_kufi: 'كوفي',
  tagline: 'سطر قصير تحت الاسم', taglineHint: 'مثلًا: فساتين سهرة في نابلس', preview: 'معاينة',
  tooLight: 'هذا اللون فاتح جدًا على الكتابة البيضاء. اختر لونًا أغمق.',
  selling: 'ما يستطيع الزبون طلبه', mode_rent: 'إيجار', mode_sell: 'شراء', mode_fit: 'موعد قياس',
  categories: 'الفئات', categoriesHint: 'فئة في كل سطر، ويصفّي الزبائن بها.', optionsLabel: 'اسم الخيارات', optionsLabelHint: 'مثل المقاسات أو الأعمار أو الدرجات',
  ask_rent: 'إيجار', ask_buy: 'شراء', ask_fitting: 'موعد قياس', dates: 'التاريخ',
  st_new: 'جديد', st_contacted: 'تم التواصل', st_confirmed: 'مؤكد', st_done: 'منتهٍ', st_cancelled: 'ملغى',
  phone: 'الهاتف', note: 'ملاحظة', waiting: '{n} جديد', whatsapp: 'واتساب', whatsappHello: 'مرحبًا {name}، معك {shop} بخصوص طلبك لـ{item}.',
  seeOnSite: 'عرضها في الموقع', deleteRequest: 'حذف الطلب', confirmDeleteRequest: 'حذف هذا الطلب نهائيًا؟',
  shopName: 'اسم المحل', shopWhatsapp: 'رقم واتساب', shopWhatsappHint: 'مع رمز الدولة، مثل ‎+970599123456. يراسل الزبائن هذا الرقم.',
  shopAddress: 'العنوان', shopCurrency: 'العملة', rentDays: 'أيام الإيجار المعتادة',
  shops: 'المحلات', shopsHint: 'كل محلات المنصة وحساباتها واشتراكاتها.', addShop: 'إضافة محل', editShop: 'تعديل المحل',
  slug: 'رابط المحل', slugHint: 'أحرف إنجليزية صغيرة وأرقام وشرطة. صفحة المحل ‎{url}', staffEmail: 'بريد دخول المحل', staffPassword: 'كلمة المرور',
  passwordHint: '10 أحرف على الأقل. أرسلها للمحل بشكل خاص.', paidUntil: 'مدفوع حتى', paidUntilHint: 'فارغ يعني بلا تاريخ انتهاء.',
  shopActive: 'المحل مفعّل', openShopPanel: 'إدارة', pickShop: 'اختر محلًا', allShops: 'كل المحلات', resetPassword: 'كلمة مرور جديدة للمحل',
  passwordSet: 'حُفظت كلمة المرور، وخرجت الجلسات القديمة.', shopOpen: 'يعمل', shopPaused: 'متوقف', shopExpired: 'غير مدفوع', newRequests: '{n} طلب جديد',
  itemsCount: '{n} قطعة', siteLink: 'موقعك', copyLink: 'نسخ الرابط', copied: 'نُسخ', shopEmail: 'بريد الطلبات الجديدة', shopEmailHint: 'اختياري. تصل الطلبات إليه بالبريد أيضًا.',
  closedNotice: 'موقعك متوقف، ولا يستطيع الزبائن إرسال طلبات. تواصل مع إدارة المنصة لإعادة تشغيله.',
  yes: 'نعم', no: 'لا', active: 'نشط', hidden: 'مخفي', review: 'بانتظار المراجعة', name: 'الاسم', status: 'الحالة', date: 'التاريخ',
  usersTotal: 'العملاء', looksTotal: 'الإطلالات المنشأة', clicksTotal: 'النقرات إلى المتاجر', revenue: 'الإيرادات',
  thisWeek: '{n} هذا الأسبوع', approxUsd: 'بما يعادل الدولار قبل عمولة المتاجر، {n} عملية دفع', looksDaily: 'الإطلالات يوميًا', clicksDaily: 'نقرات المتاجر يوميًا',
  last14: 'آخر 14 يومًا', topOccasions: 'المناسبات الأكثر طلبًا', catalogHealth: 'الكتالوج',
  demoWarning: 'الكتالوج الحالي بيانات تجريبية وهمية. احذفها قبل الإطلاق.', removeDemo: 'حذف البيانات التجريبية',
  confirmDemo: 'سيؤدي هذا إلى حذف جميع المنتجات التجريبية والإطلالات المبنية عليها. هل تريد المتابعة؟',
  reviewWarning: '{n} منتج بانتظار المراجعة ولا يظهر في الاقتراحات.', openReview: 'مراجعة الآن',
  mismatchWarning: '{n} عملية دفع لا يطابق مبلغها المبلغ المتوقع. راجعها مع بوابة الدفع.',
  showData: 'عرض الأرقام', day: 'اليوم', count: 'العدد',
  addProduct: 'إضافة منتج', editProduct: 'تعديل المنتج', nameAr: 'الاسم بالعربية', nameEn: 'الاسم بالإنجليزية', brand: 'الماركة',
  store: 'المتجر', section: 'القسم', women: 'نسائي', men: 'رجالي', category: 'الفئة', price: 'السعر', currency: 'العملة',
  color: 'اللون', silhouette: 'القصة', length: 'الطول', formality: 'درجة الرسمية (1 يومي، 5 رسمي)', modest: 'محتشم',
  imageUrl: 'رابط الصورة', buyUrl: 'رابط الشراء', source: 'المصدر', none: 'بدون', missing: 'ناقص',
  selected: 'تم تحديد {n}', approve: 'اعتماد', hide: 'إخفاء', setOccasions: 'تطبيق المناسبات',
  skippedProducts: 'تعذر اعتماد {n} لنقص الفئة أو اللون. افتحها لإكمال البيانات.',
  importTitle: 'استيراد المنتجات', importHint: 'ارفع ملف CSV من المتجر. الملفات بصيغة Google Merchant تعمل كما هي.',
  file: 'الملف', hideMissing: 'إخفاء منتجات هذا المتجر غير الموجودة في الملف', runImport: 'استيراد', importDone: 'اكتمل الاستيراد',
  created: 'أضيف', updated: 'حُدّث', inReview: 'بانتظار المراجعة', hiddenCount: 'أُخفي', errors: 'أخطاء الصفوف', row: 'الصف',
  history: 'آخر عمليات الاستيراد', downloadTemplate: 'تنزيل نموذج', importNote: 'المنتجات التي ينقصها الفئة أو اللون أو القسم أو المناسبة تنتظر المراجعة ولا تظهر في الاقتراحات حتى تعتمدها. إعادة الاستيراد تحدّث الأسعار والروابط وتحافظ على تصنيفاتك.',
  addStore: 'إضافة متجر', editStore: 'تعديل المتجر', website: 'الموقع', affiliate: 'قالب رابط العمولة',
  affiliateHint: 'اختياري. ضع {url} أو {encoded_url} مكان رابط المنتج.', feedUrl: 'رابط الخلاصة (https)', syncNow: 'مزامنة الخلاصة',
  productsCount: 'المنتجات', clicks: 'النقرات', demo: 'تجريبي',
  addOccasion: 'إضافة مناسبة', occasionId: 'الرمز (بأحرف إنجليزية)', order: 'الترتيب', occasionHint: 'صنّف المنتجات بالمناسبة الجديدة قبل تفعيلها، وإلا فلن يحصل العملاء على إطلالات لها.',
  packs: 'باقات الرصيد', credits: 'الرصيد', storeProduct: 'معرّف المنتج في App Store / Play',
  currencies: 'العملات', rate: 'قيمة الوحدة بالدولار', rateHint: 'تستخدم لتحويل أسعار المنتجات إلى عملة كل عميل.',
  freeCredits: 'الإطلالات المجانية للحسابات الجديدة', gateway: 'بوابة الدفع',
  gatewayMock: 'وضع الاختبار: لا تُخصم أموال حقيقية', gatewayTap: 'Tap Payments',
  looks: 'الإطلالات', joined: 'تاريخ الانضمام', grant: 'تعديل الرصيد', grantPrompt: 'الرصيد المراد إضافته (استخدم علامة السالب للخصم)',
  amount: 'المبلغ', customer: 'العميل', reference: 'مرجع البوابة', deleted: 'حساب محذوف',
  paid: 'مدفوع', pending: 'قيد الانتظار', failed: 'فشل', mismatch: 'المبلغ غير مطابق', refunded: 'مسترد', sandbox: 'تجريبي',
  storeBillingOn: 'الشراء عبر App Store وGoogle Play مفعّل. تُحدَّد أسعارهما في App Store Connect وPlay Console وليس هنا، والأسعار أدناه للدفع بالبطاقة على الويب فقط.',
  storeBillingOff: 'الشراء عبر المتاجر غير مفعّل. أضف مفاتيح RevenueCat إلى إعدادات الخادم قبل الإطلاق.',
  storeProductHint: 'يجب أن يطابق معرّف المنتج في المتجرين وفي RevenueCat.',
};

const errors: Record<string, { ar: string; en: string }> = {
  invalid_credentials: { ar: 'البريد أو كلمة المرور غير صحيحة', en: 'Wrong email or password' },
  rate_limited: { ar: 'محاولات كثيرة، حاول بعد دقيقة', en: 'Too many attempts, try again in a minute' },
  invalid_buy_url: { ar: 'رابط الشراء غير صالح', en: 'The buy link is not valid' },
  invalid_image_url: { ar: 'رابط الصورة غير صالح', en: 'The image link is not valid' },
  occasions_required: { ar: 'اختر مناسبة واحدة على الأقل قبل التفعيل', en: 'Pick at least one occasion before activating' },
  invalid_category: { ar: 'اختر الفئة', en: 'Choose a category' },
  invalid_color: { ar: 'اختر اللون', en: 'Choose a color' },
  invalid_csv: { ar: 'تعذرت قراءة الملف. تأكد أنه CSV', en: 'Could not read the file. Check that it is a CSV' },
  invalid_affiliate_template: { ar: 'يجب أن يحتوي القالب على {url} أو {encoded_url}', en: 'The template must contain {url} or {encoded_url}' },
  invalid_feed_url: { ar: 'رابط الخلاصة يجب أن يبدأ بـ https', en: 'The feed link must start with https' },
  feed_url_required: { ar: 'أضف رابط الخلاصة أولًا', en: 'Add a feed link first' },
  feed_unreachable: { ar: 'تعذر الوصول إلى الخلاصة', en: 'Could not reach the feed' },
  file_required: { ar: 'اختر ملفًا', en: 'Choose a file' },
  occasion_exists: { ar: 'هذا الرمز مستخدم', en: 'This code is already used' },
  invalid_input: { ar: 'تحقق من الحقول', en: 'Check the fields' },
  dates_taken: { ar: 'القطعة محجوزة في بعض هذه الأيام', en: 'The piece is already rented on some of these days' },
  not_a_jpeg: { ar: 'تعذرت قراءة إحدى الصور', en: 'One of the pictures could not be read' },
  frame_too_large: { ar: 'إحدى الصور كبيرة جدًا', en: 'One of the pictures is too large' },
  too_many_frames: { ar: 'الحد 72 صورة', en: 'At most 72 pictures' },
  no_frames: { ar: 'اختر فيديو أو صورًا', en: 'Choose a video or photos' },
  video_unreadable: { ar: 'تعذر فتح الفيديو على هذا الجهاز. جرّب فيديو بصيغة MP4 أو اختر صورًا', en: 'This device could not open the video. Try an MP4 or choose photos' },
  invalid_currency: { ar: 'اختر العملة', en: 'Choose a currency' },
  slug_taken: { ar: 'هذا العنوان مستخدم لمحل آخر', en: 'Another shop has this address' },
  invalid_slug: { ar: 'العنوان بأحرف إنجليزية صغيرة وأرقام وشرطة، من 3 إلى 30', en: 'Use 3 to 30 small English letters, digits and dashes' },
  email_taken: { ar: 'هذا البريد مستخدم لحساب آخر', en: 'Another account uses this email' },
  no_shop: { ar: 'اختر محلًا أولًا', en: 'Choose a shop first' },
  color_too_light: { ar: 'اللون فاتح جدًا، اختر لونًا أغمق', en: 'The color is too light, choose a darker one' },
  no_modes: { ar: 'اختر نوع طلب واحدًا على الأقل', en: 'Choose at least one kind of request' },
  category_in_use: { ar: 'فئة محذوفة ما زالت فيها قطع. انقل القطع أولًا', en: 'A removed category still has pieces. Move them first' },
  not_offered: { ar: 'المحل لا يقدّم هذا الطلب', en: 'The shop does not offer this' },
  not_a_png: { ar: 'الشعار يجب أن يكون صورة PNG', en: 'The logo must be a PNG picture' },
  logo_too_large: { ar: 'الشعار كبير جدًا', en: 'The logo is too large' },
  shop_not_found: { ar: 'المحل غير موجود', en: 'Shop not found' },
};

type Key = keyof typeof en;

interface I18n {
  lang: Lang;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  /** Picks the right language from a pair of database columns. */
  pick: (row: { name_ar?: string; name_en?: string }) => string;
  errorText: (code: string) => string;
  setLang: (lang: Lang) => void;
}

const Context = createContext<I18n>(null as never);

const stored = (): Lang => {
  try {
    return localStorage.getItem('admin-lang') === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(stored);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = lang === 'ar' ? ar.panel : en.panel;
    try {
      localStorage.setItem('admin-lang', lang);
    } catch {
      /* Private windows can block storage. The choice just won't persist. */
    }
  }, [lang]);

  const value = useMemo<I18n>(() => {
    const dict = lang === 'ar' ? ar : en;
    return {
      lang,
      setLang,
      t: (key, vars) => Object.entries(vars ?? {}).reduce((text, [name, v]) => text.replace(`{${name}}`, String(v)), dict[key]),
      pick: (row) => (lang === 'ar' ? row.name_ar : row.name_en) ?? '',
      errorText: (code) => errors[code]?.[lang] ?? (lang === 'ar' ? 'حدث خطأ غير متوقع' : 'Something went wrong'),
    };
  }, [lang]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);

/** Readable labels for the styling vocabulary. */
export const VOCAB: Record<string, { ar: string; en: string }> = {
  dress: { ar: 'فستان', en: 'Dress' }, abaya: { ar: 'عباية', en: 'Abaya' }, top: { ar: 'قطعة علوية', en: 'Top' },
  bottom: { ar: 'قطعة سفلية', en: 'Bottom' }, suit: { ar: 'بدلة', en: 'Suit' }, thobe: { ar: 'ثوب', en: 'Thobe' },
  outerwear: { ar: 'طبقة خارجية', en: 'Outerwear' }, shoes: { ar: 'حذاء', en: 'Shoes' }, bag: { ar: 'حقيبة', en: 'Bag' },
  accessory: { ar: 'إكسسوار', en: 'Accessory' }, headwear: { ar: 'غطاء رأس', en: 'Headwear' },
  a_line: { ar: 'قصة A', en: 'A-line' }, wrap: { ar: 'لف', en: 'Wrap' }, fitted: { ar: 'محددة', en: 'Fitted' },
  straight: { ar: 'مستقيمة', en: 'Straight' }, empire: { ar: 'إمباير', en: 'Empire' }, flowy: { ar: 'انسيابية', en: 'Flowy' },
  structured: { ar: 'مهيكلة', en: 'Structured' }, oversized: { ar: 'واسعة', en: 'Oversized' },
  high_waist: { ar: 'خصر عال', en: 'High waist' }, wide_leg: { ar: 'ساق واسعة', en: 'Wide leg' },
  tapered: { ar: 'مستدقة', en: 'Tapered' }, slim: { ar: 'ضيقة', en: 'Slim' },
  short: { ar: 'قصير', en: 'Short' }, regular: { ar: 'عادي', en: 'Regular' }, midi: { ar: 'ميدي', en: 'Midi' }, maxi: { ar: 'طويل', en: 'Maxi' },
};
