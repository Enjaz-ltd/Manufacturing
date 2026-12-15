# أوامر البناء: التقارير (الموديول 9) + Polish

## 9.1 دوال الاستعلام
اقرأ WORKLOG.md أولاً، ثم القسم 4 من docs/spec-reports.md.
Build: `lib/reports/*.ts` للتقارير السبعة + اختبارات R-1 و R-2 على المثال.
Commit: "feat(reports): report queries"

## 9.2 صفحة التقارير
Build: `manufacturing/reports` بشبكة البطاقات والرقم الرئيسي لكل تقرير؛ الصلاحيات (القسم 5).
Commit: "feat(reports): reports hub"

## 9.3 R-1 تحليل تكلفة الأمر
Commit: "feat(reports): production order cost analysis"

## 9.4 R-2 رصيد WIP ومطابقته
Commit: "feat(reports): WIP balance and reconciliation"

## 9.5 R-3 تحليل الانحرافات
Commit: "feat(reports): variance analysis"

## 9.6 R-4 أداء المراكز + R-5 تكلفة المنتج
Commit: "feat(reports): work center performance and product cost"

## 9.7 R-6 استهلاك المواد + R-7 تتبع الدفعة
Commit: "feat(reports): material consumption and batch genealogy"

(لكل تقرير: اقرأ صفه في القسم 4 والقسم 8 من spec-reports.md؛ استخدم DataTable و KPICard والرسوم.)

## 9.8 اختبار التدفق
اختبار: R-1 للأمر الرئيسي يطابق المثال؛ R-2 فرق 0.00؛ R-7 لـ B-1215 في الاتجاهين.

---

## Polish
### P.1 البحث العام
Build: Ctrl K يبحث في الأوامر والـ BOMs والمراكز والعمليات والمستندات والدفعات. Commit: "feat: global search"
### P.2 الإشعارات
Build: (roadmap §5.2) في جرس الشريط. Commit: "feat: unified notifications"
### P.3 اللوحة التنفيذية
Build: `/dashboard` + لوحة التصنيع بمؤشرات كل الموديولات. Commit: "feat: executive dashboard"
### P.4 مراجعة الواقعية
Build: صفر أخطاء/تحذيرات في الـ console، لا شاشات فارغة، جولة كاملة في الوضعين، `npm run build` و `vitest` ناجحان. Commit: "chore: final realism review"
