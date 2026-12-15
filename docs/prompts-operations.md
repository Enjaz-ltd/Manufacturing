# أوامر البناء: العمليات (الموديول 2)

## 2.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسمين 2 و 8 من docs/spec-operations.md.
Build: المسارات؛ `mock-data/operations.json` (عصر، خلط وبسترة بنموذج Brix، تعبئة + عمليات إضافية منها "تجفيف آلي" بعمال 0)؛ API؛ الـ Store.
Commit: "feat(operations): scaffold routes, mock data and API"

## 2.2 القائمة
اقرأ القسمين 6 و 8 من spec-operations.md.
Build: ListPage بالتبويبات والفلاتر والأعمدة + KPIs.
Commit: "feat(operations): list screen"

## 2.3 التفاصيل
اقرأ القسمين 4 (OP-9) و 8 من spec-operations.md.
Build: تبويبات عام، الأوقات (مع شرح قواعد الوقت)، التعليمات والمرفقات، أين تُستخدم، سجل التدقيق.
Commit: "feat(operations): detail screen"

## 2.4 الإنشاء والتعديل
اقرأ القسم 4 من spec-operations.md.
Build: نموذج بالتحققات OP-1…OP-5، OP-8؛ وقت الآلة يظهر بـ "تستخدم آلة"؛ المرفقات.
Commit: "feat(operations): create and edit form"

## 2.5 الإجراءات والمؤشرات + 2.6 اختبار التدفق
اقرأ القسمين 3 و 4 (OP-6، OP-7) من spec-operations.md.
Build: تنشيط/إلغاء تنشيط/حذف بالتحقق؛ صلاحيات العمليات في المصفوفة؛ ربط المؤشرات. ثم اختبار: إنشاء عملية بلا عمال ولا آلة (رفض OP-5) ← إضافة وقت انتظار ← حفظ ← تعطيل.
Commit: "feat(operations): actions, permissions and KPIs"
