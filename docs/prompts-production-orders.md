# أوامر البناء: أوامر الإنتاج (الموديول 5)

## 5.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسم 2 من docs/spec-production-orders.md.
Build: المسارات؛ `mock-data/production-orders.json`: **أمر عصير برتقال 1000 علبة في مسودة** (للعرض الحي) + نحو 25 أمراً بكل الحالات للمنتجات الأخرى، منها أوامر فرعية، أمر "بلا حجز"، أمر عاجل بانتظار مواد، أمر ملغى. **الأوامر غير المسودة تُولَّد بتشغيل المحرك على سيناريو** (سكربت `scripts/seed.ts`) لا بأرقام يدوية، لضمان الاتساق؛ API؛ الـ Store.
Commit: "feat(production-orders): scaffold routes, mock data and API"

## 5.2 القائمة
اقرأ القسمين 6 و 8 من spec-production-orders.md.
Build: ListPage بنمط صورة الفواتير (تبويبات الحالات بعدّاد، الفلاتر، التجميع، الأعمدة، صف المجموع) + KPIs.
Commit: "feat(production-orders): list screen"

## 5.3 التفاصيل
اقرأ القسم 8 من spec-production-orders.md.
Build: DocumentLayout بكل التبويبات للقراءة (المكوّنات، أوامر العمل، الثانوي، التكلفة المخططة، القواعد، الأوامر الفرعية، المستندات، رصيد WIP، الملاحظات، Timeline التدقيق)؛ أزرار حسب الحالة والدور (معطلة حتى تُبنى).
Commit: "feat(production-orders): detail screen"

## 5.4 المحرك: الإطلاق والتكلفة المخططة
اقرأ القسم 4 (PO-1…PO-12) من spec-production-orders.md.
Build: `lib/engine/release.ts` و `planned-cost.ts` (باستخدام explode و overhead)؛ اختبارات المثال: 3,319.00 و 3.319؛ الفرعي 1,200 و 7.20 و 1.00؛ أوقات أوامر العمل (5س/1س انتظار، 3س).
Commit: "feat(production-orders): release and planned cost engine"

## 5.5 محرك الحجز
اقرأ القسم 4 (PO-8، PO-9، RS-1…RS-7) من spec-production-orders.md.
Build: `lib/engine/reservation.ts`؛ اختبارات: حجز المتوفر عند الإطلاق، ترتيب الحجز التلقائي (أولوية ← بداية ← إطلاق)، أولوية سطر الأب، إلغاء الحجز يذهب للعاجل، "حجز" يعيده؛ حالة التوفر والجاهزية (المثال: جزئي ← غير جاهز؛ الفرعي: متوفر بالبديل).
Commit: "feat(production-orders): reservation engine"

## 5.6 الإنشاء والتعديل
اقرأ القسمين 4 (PO-13، PO-17) و 8 من spec-production-orders.md.
Build: نموذج المسودة: المنتج ← اقتراح BOM الافتراضي، الكمية، التواريخ، الأولوية، المستودع؛ حذف المسودة.
Commit: "feat(production-orders): create and edit form"

## 5.7 نافذة الإطلاق والأوامر الفرعية
اقرأ القسم 4 (PO-5، PO-6) و 8 من spec-production-orders.md.
Build: نافذة الإطلاق (معاينة التفجير، جدول نصف المصنّع بكمية قابلة للتعديل 0…المطلوب، ملخص الحجز والتكلفة)؛ إنشاء الأوامر الفرعية مُطلقة متكرراً؛ تحديث `productionCommitted` و `productionOrdered`؛ سجل التدقيق.
Commit: "feat(production-orders): release dialog and sub-orders"

## 5.8 الإلغاء وإلغاء الحجز وأمر فرعي للنقص
اقرأ القسم 4 (PO-14، PO-15، PO-16، RS-6، RS-7) من spec-production-orders.md.
Build: الإجراءات الثلاثة بنوافذها وتحذيراتها وصلاحياتها.
Commit: "feat(production-orders): status state machine and exceptional actions"

## 5.9 المؤشرات + اختبار التدفق
Build: ربط المؤشرات. اختبار: إطلاق أمر العصير (الأمر الفرعي 150، الحجز، التكلفة 3,319.00) ← إلغاء حجز أمر قديم يحبس مادة لأمر عاجل ← إلغاء أمر مُطلق بلا حركات.
Commit: "feat(production-orders): wire module KPIs"
