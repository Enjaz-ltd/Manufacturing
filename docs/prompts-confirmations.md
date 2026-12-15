# أوامر البناء: أوامر العمل والتأكيدات (الموديول 7)

## 7.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسم 2 من docs/spec-confirmations.md.
Build: المسارات `manufacturing/work-orders` و `confirmations`؛ نماذج الجودة؛ التأكيدات المولدة من البذر؛ API؛ الـ Store.
Commit: "feat(confirmations): scaffold routes, mock data and API"

## 7.2 أوامر العمل لكل مركز
اقرأ القسم 8 من spec-confirmations.md.
Build: لوحة المشرف بالمركز والتبويبات والترتيب والزر "تأكيد".
Commit: "feat(confirmations): work orders by work center"

## 7.3 قائمة التأكيدات
Build: ListPage بالتبويبات والفلاتر والأعمدة.
Commit: "feat(confirmations): confirmations list"

## 7.4 المحرك
اقرأ القسم 4 (CF-6…CF-9، CF-12) من spec-confirmations.md.
Build: `lib/engine/confirmation.ts` (التكلفة بالأسعار الحالية المثبتة، الإعداد مرة لكل مركز، Backflush بالنسبة، القيد 3)؛ اختبارات: 250.00، 360، 420 + 272.40، 312 + 181.60.
Commit: "feat(confirmations): confirmation costing and backflush engine"

## 7.5 مستند التأكيد
اقرأ القسمين 4 (CF-1…CF-5) و 8 من spec-confirmations.md.
Build: المستند بتبويبات الموظفين ونموذج الجودة ومعاينة الـ Backflush والمحاسبة؛ التحققات؛ الترحيل.
Commit: "feat(confirmations): confirmation document and validation"

## 7.6 الانتقالات + 7.7 التصحيح
اقرأ القسم 3 و CF-10، CF-11 من spec-confirmations.md.
Build: انتقالات أوامر العمل والأمر؛ تصحيح التأكيد (يعكس القيد والتراكمات والـ Backflush).
Commit: "feat(confirmations): work order state machine and corrections"

## 7.8 إنجاز الأمر بالكامل
اقرأ FC-1 من spec-confirmations.md.
Build: نافذة المعاينة في الأمر ← إنشاء الصرف والتأكيدات والاستلام منفصلة.
Commit: "feat(production-orders): complete order in one step"

## 7.9 المؤشرات + اختبار التدفق
Build: المؤشرات. اختبار المثال ⑤–⑫: صرف يدوي، تأكيد خلط (Brix إلزامي)، تعديل سعر عامل التعبئة إلى 22 كمحاسب، تأكيد تعبئة جزئي، استلام 600، نهائي بهالك 10، إرجاع سكر 1، استلام 390 "آخر استلام" ← مُنتَج.
Commit: "feat(confirmations): wire module KPIs"
