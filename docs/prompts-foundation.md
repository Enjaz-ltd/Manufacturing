# أوامر البناء: الأساس (المرحلة 0)

> كل أمر = commit واحد + سطر في WORKLOG.md. المرجع: roadmap.md §2–§3، project-brief.md.

## 0.1 إعداد المشروع
اقرأ WORKLOG.md أولاً (إن وُجد)، ثم project-brief.md §2 و roadmap.md §3.
Build: مشروع Next.js (App Router، TypeScript، Tailwind v4، ESLint)، shadcn/ui، next-themes، lucide-react، zustand، vitest. هيكل المجلدات كما في roadmap §3. `CLAUDE.md` بالقواعد الإلزامية (Playbook §5) حرفياً + ملاحظات المشروع (عربي فقط، USD، المحرك في lib/engine). سكربت `dev` يحذف `.next` قبل البدء.
Not yet: أي صفحات.
Commit: "chore: project setup"

## 0.2 WORKLOG.md
Build: ترويسة القواعد الثابتة (append-only، صيغة الإدخال من Playbook §13) + أول إدخال.
Commit: "docs: add worklog"

## 0.3 الهوية
Build: متغيرات دلالية في `globals.css` (`@theme inline`): أزرق داكن أساسي (#0B1F4B تقريباً)، أزرق الشعار، ألوان الحالات (مسودة رمادي، مُطلق أزرق، قيد التنفيذ برتقالي، مُنتَج أخضر فاتح، مغلق أخضر، ملغى أحمر)، `bg-brand-gradient`؛ شعار "ERP" SVG في `public/brand/`؛ favicon.
Commit: "feat: design tokens and brand"

## 0.4 الثيم
Build: فاتح (افتراضي) + داكن متناسق؛ `enableSystem={false}`، `suppressHydrationWarning`.
Commit: "feat: light and dark theme"

## 0.5 النصوص والخط
Build: `lang="ar" dir="rtl"` على الخادم؛ IBM Plex Sans Arabic عبر `--font-sans`؛ `lib/i18n/labels.ts` (الموديولات، الحالات، الأزرار المشتركة، الأدوار، الأخطاء)؛ `lib/format.ts` (التاريخ YYYY-MM-DD، المبالغ 2، تكلفة الوحدة 3، USD، أرقام لاتينية).
Commit: "feat: arabic labels and fonts"

## 0.6 الهيكل
Build: Sidebar يمين بقائمة الـ ERP كاملة كما في الصورة (صندوق الوارد، الإدارة، إدارة الشحن، نقاط البيع، المبيعات، السوق، إدارة المخزون، الموارد البشرية، الرواتب، المالية، أمان، المشتريات، الأرشيف، الاستمارات، علاقات العملاء، المشاريع، **التصنيع**، الإشعارات، الجدولة، المهام، مسارات الاعتماد) — مجموعات قابلة للطي، الرابط النشط مميز، طي القائمة؛ Topbar (إضافة +، بحث Ctrl K، الثيم، الترجمة (معطل بتلميح "عربي فقط")، الرسائل، الإشعارات، المستخدم/الدور)؛ Breadcrumbs؛ صفحة `ComingSoon` للمسارات غير المبنية.
Commit: "feat: app shell"

## 0.7 الدخول والأدوار
Build: `/login` باختيار الدور (7 أدوار من project-brief §4)؛ `RoleProvider`؛ `RoleSwitcher` في الشريط؛ `lib/permissions.ts` بكل صلاحيات `Manufacturing.*` و Inventory من كل ملفات spec؛ `useCan` و `<Can>`.
Commit: "feat: mock auth and roles"

## 0.8 مكتبة المكوّنات (كاملة)
اقرأ الصورتين في project-brief §3.
Build:
- `ListPage` + `DataTable` (نمط صورة الفواتير: تبويبات حالات بعدّاد، بحث، `FilterSelect`، تجميع حسب، اختيار الأعمدة، ترتيب، تحديد صفوف، صف مجموع، ترقيم بـ "عدد الصفوف"، تمرير أفقي، أزرار "إضافة" و"إجراءات")
- `DocumentLayout` (نمط "مستند جديد": العنوان والمسار، ملخص مبلغ، أزرار حفظ/ترحيل منسدل، إغلاق، إجراءات، التفاصيل؛ ترويسة حقول بشبكة؛ تبويبات بأيقونات) + `LinesGrid` (إضافة سطر، اختيار من القائمة، أعمدة قابلة للتحرير، إخفاء أعمدة) + محرر ملاحظات بسيط
- `StatusBadge`، `KPICard`، `Modal`، `ConfirmDialog`، `Timeline`، `AuditTrail`، `FormField`، `EmptyState`، `ErrorState`، `LoadingSkeleton`
- `SearchableSelect` + منتقيات: `ItemSelect`، `WarehouseSelect`، `WorkCenterSelect`، `OperationSelect`، `EmployeeSelect`، `AccountSelect`، `CostCenterSelect`، `BomSelect`، `ProductionOrderSelect`
- `ChipListEditor`، `Attachments` (رفع ومعاينة وهميان)، `ModuleScreensGrid`، `JournalEntryView` (مدين/دائن/مركز تكلفة/مرجع)، `NumberInput` (دقة)، `DateInput`، `TreeView`
- صفحة `/dev/components` لعرضها
Commit: "feat: shared component library"

## 0.9 البنية الوهمية
Build: `lib/mock-api.ts` (تأخير 300–600 مللي ثانية، أخطاء اختيارية)؛ `/api/health`؛ البيانات المرجعية في `mock-data/` (المنظمة، المستودعات م-خام/م-تام وغيرها بحساباتها، الأصناف العشرة + أصناف إضافية بوحداتها ودقة التقريب، موظفو HR، مراكز التكلفة، دليل الحسابات، الأصول الثابتة، نماذج الجودة، الفترات، المستخدمون) ومساراتها في `app/api/`؛ `lib/store/` (Zustand + persist) يُملأ من الـ API، وزر "إعادة ضبط البيانات"؛ سجل تدقيق موحد؛ مولّد أرقام المستندات.
Commit: "feat: mock api, reference data and client store"

> **نقطة توقف:** تحقق من الدخول، الشعار في الوضعين، القائمة كاملة، تبديل الدور، صفحة المكوّنات.
