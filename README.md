# تطبيق تنسيق الإطلالات

يدخل العميل لون بشرته وشكل جسمه وطوله ووزنه ومناسبته وميزانيته، فيحصل على إطلالة كاملة مع روابط شراء مباشرة.

| المجلد | المحتوى |
| --- | --- |
| `mobile/` | تطبيق الجوال (Expo / React Native) بالعربية والإنجليزية |
| `server/` | الخادم وقاعدة البيانات ومحرك الاقتراحات والدفع واستيراد المنتجات |
| `admin/` | لوحة التحكم، وتعمل من الخادم على `/admin/` |
| `web/` | موقع الفساتين التفاعلي ثلاثي الأبعاد (three.js)، ويعمل من الخادم على `/` |

## التشغيل المحلي

يتطلب Node 22.18 أو أحدث.

```bash
cd admin && npm install && npm run build
cd ../server && npm install && cp .env.example .env
```

املأ `JWT_SECRET` و`ADMIN_PASSWORD` في `server/.env`، ثم:

```bash
npm run seed
npm run dev
```

وفي طرفية أخرى:

```bash
cd mobile && npm install && npm run web
```

- التطبيق: http://localhost:8081
- لوحة التحكم: http://localhost:4000/admin/
- الاختبارات: `npm test` داخل `server/`

للتجربة على هاتف حقيقي: اضبط `PUBLIC_URL` في `server/.env` على عنوان جهازك في الشبكة. تبديل اتجاه الواجهة على الهاتف لا يعمل في Expo Go ويحتاج نسخة تطوير (`eas build --profile development`).

## استبدال الهوية المؤقتة

1. `mobile/src/lib/brand.ts`: الاسم والألوان والخطوط.
2. `mobile/src/components/Logo.tsx`: الشعار.
3. `mobile/app.json` و`mobile/assets/`: اسم التطبيق وأيقونته ومعرّفات المتاجر (`com.example.etlala`).
4. `admin/src/styles.css`: ألوان اللوحة في أعلى الملف.
5. `BRAND_NAME_AR` و`BRAND_NAME_EN` في إعدادات الخادم.

## قبل الإطلاق

- احذف البيانات التجريبية من لوحة التحكم (زر في صفحة نظرة عامة)، وأضف المتاجر والمنتجات الحقيقية.
- راجع أسعار الباقات وأسعار الصرف، فالقيم الحالية مؤقتة.
- بوابة الدفع على الويب: `PAYMENT_PROVIDER=tap` و`TAP_SECRET_KEY`. جُرّب الربط مع محاكٍ محلي يتبع توثيق Tap، ولم يُجرَّب بعد مع حساب Tap حقيقي.
- **الشراء داخل التطبيق:** على iOS وAndroid تتم المشتريات عبر المتجرين من خلال RevenueCat، وتبقى Tap لنسخة الويب فقط. خطوات التفعيل في القسم التالي.
- البريد: `RESEND_API_KEY` و`MAIL_FROM` لرموز استعادة كلمة المرور. لم يُجرَّب الإرسال الفعلي.
- سياسة الخصوصية والشروط في `mobile/src/lib/strings.ts` مسودات تحتاج مراجعة قانونية وبيانات شركتك.
- قاعدة البيانات SQLite تناسب خادمًا واحدًا مع نسخ احتياطي لملف `server/data/app.db`. عند التوسع لأكثر من خادم تُنقل إلى PostgreSQL.
- التسجيل لا يتحقق من ملكية البريد، لذا يمكن تكرار الإطلالة المجانية ببريد جديد. قيمة الرصيد المجاني قابلة للتعديل من اللوحة.

## تفعيل الشراء عبر المتاجر

1. افتح حسابي مطور لدى Apple وGoogle، وأنشئ التطبيق في كل منهما بالمعرّف النهائي بدل `com.example.etlala` في `mobile/app.json`.
2. أنشئ لكل باقة منتجًا استهلاكيًا (Consumable) بالمعرّف نفسه في المتجرين، مثل `etlala_looks_5`، وحدد سعره هناك.
3. أنشئ مشروعًا في RevenueCat، واربط المتجرين، وأضف المنتجات، ولا تربطها بأي Entitlement.
4. فعّل إشعارات المتجرين داخل RevenueCat (Platform Server Notifications)، فهي شرط لوصول إشعارات الاسترداد.
5. أضف Webhook إلى `https://خادمك/webhooks/revenuecat`، واجعل قيمة ترويسة Authorization عبارة عشوائية من 24 حرفًا على الأقل.
6. في إعدادات الخادم: `REVENUECAT_SECRET_KEY` (مفتاح سري من نوع v1) و`REVENUECAT_WEBHOOK_AUTH` (العبارة نفسها).
7. في `mobile/.env`: `EXPO_PUBLIC_REVENUECAT_IOS_KEY` و`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`. راجع `mobile/.env.example`.
8. في لوحة التحكم، صفحة الأسعار: اكتب معرّف منتج كل باقة.
9. ابنِ نسخة تطوير بالأمر `npx eas-cli@latest build --profile development`، فالشراء الحقيقي لا يعمل في Expo Go، وجرّبه بحساب Sandbox في Apple وحساب اختبار في Google.

الباقة التي لا تحمل معرّفًا، أو لا يعيد المتجر سعرها، لا تظهر في التطبيق. وبعد تفعيل RevenueCat يرفض الخادم أي دفع بالبطاقة من تطبيقي الجوال.

## موقع الفساتين ثلاثي الأبعاد

```bash
cd web && npm install && npm run build
```

بعد البناء يقدّمه الخادم على http://localhost:4000. أثناء التطوير: `npm run dev` داخل `web/` على http://localhost:5175.

- **الفساتين وألوانها ونصوصها:** `web/src/data.ts`. الأسعار والإخفاء من لوحة التحكم، صفحة «فساتين 3D».
- **مواعيد القياس:** تصل إلى لوحة التحكم، صفحة «مواعيد القياس».
- **الهوية:** أعلى `web/src/style.css`، وألوان الجدران في `web/src/data.ts`.
- **فستان جديد:** أضف وصفه في `GOWNS` داخل `web/tools/make_gowns.py`، ثم شغّل Blender، ثم أضفه في `web/src/data.ts` و`server/src/db/reference.ts`:

```bash
blender -b --factory-startup --python web/tools/make_gowns.py -- اسم_الفستان
```

ملفات المجسّمات بامتداد `.gown` وليس `.bin` عمدًا: برامج التنزيل مثل IDM تخطف ملفات `.bin` من المتصفح فلا يظهر الفستان.
