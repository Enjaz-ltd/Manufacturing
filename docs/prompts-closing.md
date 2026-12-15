# أوامر البناء: الإغلاق والانحرافات (الموديول 8)

## 8.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسم 2 من docs/spec-closing.md.
Build: المسار `manufacturing/closings`؛ الفترات؛ المبيعات المرجعية (300 علبة من B-1215)؛ الإغلاقات المولدة من البذر للأوامر المغلقة؛ API؛ الـ Store.
Commit: "feat(closing): scaffold routes, mock data and API"

## 8.2 المحرك + اختبار المثال الكامل
اقرأ القسم 4 (CL-4…CL-12) من spec-closing.md.
Build: `lib/engine/closing.ts` (التحميل الفعلي، المستهدف، الفئات التسع، الهالك، التسوية معياري/متوسط/FIFO، القيود 5أ–5د) + اختبار تكامل يشغّل **مثال العصير كاملاً من المسودة** عبر الـ Store ويتحقق من كل رقم في الملف حتى WIP = 0.00 وحساب 1145 = 0.00.
Commit: "feat(closing): closing and variance engine with end-to-end example test"

## 8.3 القائمة + 8.4 نافذة الإغلاق
اقرأ القسم 8 من spec-closing.md.
Build: قائمة الإغلاقات؛ نافذة الإغلاق من الأمر بالشروط والتحذيرات والمعاينة الكاملة.
Commit: "feat(closing): closing list and close dialog"

## 8.5 مستند الإغلاق + 8.6 إعادة الفتح
اقرأ القسمين 4 (RO-1، RO-2) و 8 من spec-closing.md.
Build: المستند بتبويباته؛ تبويب التكلفة في الأمر المغلق؛ إعادة الفتح بالصلاحية والفترة.
Commit: "feat(closing): closing document and reopen"

## 8.7 المؤشرات + اختبار التدفق في المتصفح
Build: المؤشرات. اختبار: تشغيل المثال كله في المتصفح من "إعادة ضبط البيانات" ← إغلاق الفرعي (6.00) ← إغلاق الرئيسي (21.99، الفئات، 7.81 / 3.39) ← إعادة فتح ← إغلاق مجدداً ← محاولة إعادة فتح في فترة مقفلة.
Commit: "feat(closing): wire module KPIs"
