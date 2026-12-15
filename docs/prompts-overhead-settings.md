# أوامر البناء: نسب التحميل والإعدادات (الموديول 4)

## 4.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسم 2 من docs/spec-overhead-settings.md.
Build: المسارات؛ `mock-data/overhead-rates.json` (كهرباء، إدارة المصنع + الأمثلة الإضافية)، `mock-data/manufacturing-settings.json`؛ API؛ الـ Store.
Commit: "feat(overhead-rates): scaffold routes, mock data and API"

## 4.2 القائمة والتفاصيل
اقرأ القسم 8 من spec-overhead-settings.md.
Build: القائمة بالتبويبات والفلاتر والأعمدة؛ التفاصيل مع "الأوامر التي طُبِّقت عليها" (EmptyState حتى الموديول 5) وسجل التدقيق.
Commit: "feat(overhead-rates): list and detail screens"

## 4.3 النموذج والتحقق
اقرأ القسم 4 (OH-1…OH-4) من spec-overhead-settings.md.
Build: النموذج بوحدة معدل متغيرة ومرجع نطاق متغير؛ التحققات؛ تنشيط/حذف.
Commit: "feat(overhead-rates): create form and rules"

## 4.4 المحرك
اقرأ القسم 4 (OH-5…OH-8) من spec-overhead-settings.md.
Build: `lib/engine/overhead.ts`: اختيار الأخص لكل أساس، الحساب لكل أمر عمل للساعات/نطاق المركز، إخراج أسطر التحميل؛ اختبارات: المخطط لعصير 1000 = 160 + 44؛ قاعدة منتج على أساس واحد لا تلغي بقية الأسس.
Commit: "feat(overhead-rates): overhead calculation engine"

## 4.5 محاكي الأولوية + 4.6 الإعدادات
اقرأ القسمين 2 و 8 من spec-overhead-settings.md.
Build: محاكي الأولوية؛ صفحة `manufacturing/settings` (المستودعان، الحسابات بالفئات، ملاحظة "ما ليس في الإعدادات")، صلاحية `Manufacturing.Settings`.
Commit: "feat(manufacturing): settings screen and overhead simulator"

## 4.7 المؤشرات + اختبار التدفق
Build: المؤشرات. اختبار: قاعدة نشطة ثانية بنفس الأساس والنطاق (رفض OH-2) ← قاعدة لمنتج ← المحاكي يعرض الأخص.
Commit: "feat(overhead-rates): wire module KPIs"
