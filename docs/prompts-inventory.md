# أوامر البناء: المخزون (الموديول 6)

## 6.1 البيانات والـ API
اقرأ WORKLOG.md أولاً، ثم القسم 2 من docs/spec-inventory.md.
Build: المسارات تحت `inventory/`؛ `mock-data/inventory-balances.json`، `batches.json` (بتواريخ انتهاء لاختبار FEFO + دفعة منتهية + مقفلة)، `cost-layers.json`، والمستندات المولدة من سكربت البذر للأوامر غير المسودة؛ API؛ الـ Store.
Commit: "feat(inventory): scaffold routes, mock data and API"

## 6.2 المحرك: الدفعات والتكلفة والقيود
اقرأ القسم 4 (GI-5، GR-5) من spec-inventory.md وخريطة القيود في spec-closing.md §4.
Build: `lib/engine/batches.ts` (FEFO/FIFO، طرح المحجوز، استبعاد المنتهي/المقفل)، `lib/engine/costing.ts` (FIFO/متوسط/معياري)، `lib/engine/posting.ts` (القيود 1، 2، 4)؛ اختبارات: صرف المركّز 50 × 8.00 + 150 × 7.24 = 1,486.00؛ صرف الفرعي 906.00.
Commit: "feat(inventory): batch selection, costing and posting engine"

## 6.3 القوائم
اقرأ القسم 8 من spec-inventory.md.
Build: قائمتا الإخراج والإدخال بتبويباتهما وأعمدتهما.
Commit: "feat(inventory): goods issue and receipt lists"

## 6.4 الإخراج اليدوي من الأمر
اقرأ القسم 4 (GI-1…GI-10) من spec-inventory.md.
Build: زر "صرف المواد" يفتح إخراجاً مملوءاً بالمكوّنات اليدوية المتبقية؛ نافذة الدفعات المقترحة؛ الاستبدال اليدوي والتلقائي؛ السياسة (21 ✓، 21.1 ✗)؛ تبويب المحاسبة؛ الترحيل يحدّث الأمر والحجز والحالة.
Commit: "feat(inventory): goods issue against production order"

## 6.5 استلام الإنتاج
اقرأ القسم 4 (GR-1…GR-8) من spec-inventory.md.
Build: زر "استلام إنتاج" ← إدخال مملوء؛ الحدود؛ الدفعة المقترحة؛ "آخر استلام — أنهِ الأمر"؛ الثانوي؛ Backflush للمكوّنات غير المرتبطة؛ التقييم والقيد.
Commit: "feat(inventory): production receipt"

## 6.6 الإرجاع + 6.7 التصحيح
اقرأ القسم 4 (RT-1…RT-4، CR-1، CR-2) من spec-inventory.md.
Build: "إرجاع مواد زائدة" بنفس الدفعات والتكلفة؛ "تصحيح" على كل إخراج/إدخال يعكس كل الآثار.
Commit: "feat(inventory): component return and corrections"

## 6.8 الأحداث والحجز التلقائي
اقرأ القسم 1 من spec-inventory.md و RS-1، RS-2 من spec-production-orders.md.
Build: معالجات الأحداث في الـ Store؛ "إدخال عادي" مبسط (شراء/تحويل وارد) لاختبار الحجز التلقائي؛ إشعار عند حدوث حجز تلقائي.
Commit: "feat(inventory): stock-in events and auto reservation"

## 6.9 الأرصدة والدفعات والمؤشرات + اختبار التدفق
Build: شاشتا الأرصدة (مع تفاصيل الحجز) والدفعات؛ المؤشرات. اختبار: الأمر الفرعي: صرف (250 + 60 بديل) ← استلام 150 + 120 قشر ← الحجز الآلي للأب 200/200 ← الأمر الرئيسي جاهز.
Commit: "feat(inventory): balances, batches and KPIs"
