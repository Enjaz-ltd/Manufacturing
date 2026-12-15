# أوامر البناء: مراكز العمل (الموديول 1)

## 1.1 المسارات والبيانات
اقرأ WORKLOG.md أولاً، ثم القسمين 2 و 8 من docs/spec-work-centers.md.
Build: مسارات `manufacturing/` (لوحة فارغة بـ ModuleScreensGrid) و `manufacturing/work-centers` و `[id]` و `new`؛ روابط القائمة الجانبية لكل شاشات التصنيع (غير المبنية ← ComingSoon)؛ `mock-data/work-centers.json` (المراكز الثلاثة من المثال + 4 إضافية، واحد غير نشط) مع المعدات والموظفين؛ `/api/manufacturing/work-centers`؛ شريحة الـ Store.
Not yet: الشاشات.
Commit: "feat(work-centers): scaffold routes, mock data and API"

## 1.2 القائمة
اقرأ القسمين 6 و 8 من spec-work-centers.md.
Build: `ListPage` بالتبويبات والفلاتر والأعمدة المحددة؛ KPICards في الرأس؛ الحالات: تحميل/فارغ/خطأ.
Commit: "feat(work-centers): list screen"

## 1.3 التفاصيل
اقرأ القسم 8 من spec-work-centers.md.
Build: `DocumentLayout` للقراءة بالتبويبات: عام، التكلفة والأوقات، المعدات، الموظفون، أين يُستخدم (يُملأ لاحقاً من الـ BOMs — يعرض EmptyState الآن)، أوامر العمل، سجل التدقيق.
Commit: "feat(work-centers): detail screen"

## 1.4 الإنشاء والتعديل
اقرأ القسمين 2 و 4 من spec-work-centers.md.
Build: نموذج بالتحققات WC-1…WC-8 و WC-11 (رسائل عربية تحت الحقول)؛ جداول المعدات والموظفين بالمنتقيات؛ المحاسب يعدّل حقلي السعر فقط؛ كل حفظ يضيف سطر تدقيق (بالقيم القديمة والجديدة للسعر — WC-12).
Commit: "feat(work-centers): create and edit form"

## 1.5 الإجراءات
اقرأ القسمين 3 و 4 من spec-work-centers.md.
Build: تنشيط/إلغاء تنشيط، حذف بتحقق WC-9/WC-10 (ConfirmDialog)؛ أزرار حسب الدور.
Commit: "feat(work-centers): status actions and rules"

## 1.6 شاشة صلاحيات التصنيع
اقرأ القسم 5 من كل ملفات spec.
Build: `manufacturing/permissions` — مصفوفة دور × صلاحية لكل صلاحيات `Manufacturing.*` و Inventory المرتبطة، تبديلات شكلية تُحفظ في الـ Store وتؤثر على `useCan`.
Commit: "feat(manufacturing): permissions matrix screen"

## 1.7 المؤشرات + 1.8 اختبار التدفق
Build: ربط مؤشرات القسم 6 من البيانات. ثم: إنشاء مركز ← تعديل السعر كمحاسب ← إلغاء تنشيط ← محاولة حذف مركز مستخدم ← سجل التدقيق ← الوضع الداكن.
Commit: "feat(work-centers): wire module KPIs"
