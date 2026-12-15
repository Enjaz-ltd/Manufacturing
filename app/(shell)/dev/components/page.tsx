"use client";

/**
 * Component gallery (dev only). Sample rows below are inline on purpose: this
 * page documents the shared components and is not a product screen.
 */
import { Boxes, ClipboardCheck, Factory, Gauge, Layers, PackageCheck, Save, Send, Truck, Wrench, XCircle } from "lucide-react";
import { useState } from "react";
import { Attachments } from "@/components/common/attachments";
import { ChipListEditor } from "@/components/common/chip-list-editor";
import { AccountSelect, CostCenterSelect, EmployeeSelect, ItemSelect, UomSelect, WarehouseSelect } from "@/components/common/entity-selects";
import { useDataStatus } from "@/lib/store/data";
import { FieldGrid, FormField, NumberInput, DateInput, ReadField } from "@/components/common/form-field";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ConfirmDialog, Modal } from "@/components/common/modal";
import { ModuleScreensGrid } from "@/components/common/module-screens-grid";
import { SearchableSelect } from "@/components/common/searchable-select";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/common/states";
import { StatusBadge } from "@/components/common/status-badge";
import { AuditTrail } from "@/components/common/timeline";
import { TreeView } from "@/components/common/tree-view";
import { DataTable } from "@/components/data-table/data-table";
import { DocumentLayout, Section } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { CellInput, LinesGrid } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { Button } from "@/components/ui/button";
import { formatAmount, formatQty, formatUnitCost } from "@/lib/format";
import type { Attachment } from "@/lib/types/common";

type DemoRow = { id: string; number: string; product: string; qty: number; status: "draft" | "released" | "closed"; cost: number };
const demoRows: DemoRow[] = [
  { id: "1", number: "MO-2026-000014", product: "عصير برتقال 250 مل", qty: 1000, status: "draft", cost: 3319 },
  { id: "2", number: "MO-2026-000015", product: "مركّز برتقال (لتر)", qty: 150, status: "released", cost: 1200 },
  { id: "3", number: "MO-2026-000009", product: "عصير تفاح 1 لتر", qty: 500, status: "closed", cost: 2210.5 },
];
const statusMap = { draft: { label: "مسودة", tone: "neutral" }, released: { label: "مُطلق", tone: "info" }, closed: { label: "مغلق", tone: "success" } } as const;

export default function ComponentsGallery() {
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [sel, setSel] = useState<string | null>("wc-1");
  const [num, setNum] = useState<number | null>(20);
  const [date, setDate] = useState("2026-12-15");
  const [chips, setChips] = useState<string[]>(["emp-1", "emp-2"]);
  const [atts, setAtts] = useState<Attachment[]>([]);
  const [notes, setNotes] = useState("<b>دفعة</b> للعميل الرئيسي");
  const status = useDataStatus();
  const [pick, setPick] = useState<Record<string, string | null>>({ item: "itm-sugar", wh: "wh-raw" });
  const setP = (k: string) => (v: string | null) => setPick((p) => ({ ...p, [k]: v }));
  const [lines, setLines] = useState([
    { item: "سكر (كغم)", qty: 20, cost: 3 },
    { item: "علبة فارغة", qty: 1010, cost: 0.4 },
  ]);

  return (
    <DocumentLayout
      title="معرض المكوّنات"
      crumbs={[{ label: "معرض المكوّنات" }]}
      status={<StatusBadge label="مُطلق" tone="info" />}
      subtitle="MO-2026-000014"
      summary={[{ label: "التكلفة المخططة", value: formatAmount(3319), unit: "USD" }]}
      primary={{ key: "save", label: "حفظ", icon: Save, onClick: () => setConfirm(true) }}
      primaryMenu={[
        { key: "post", label: "حفظ وترحيل", icon: Send },
        { key: "forbidden", label: "إغلاق الأمر", perm: "Manufacturing.ProductionOrders.Close" },
      ]}
      actions={[
        { key: "a1", label: "إلغاء الحجز", icon: XCircle, disabledReason: "الأمر في حالة مسودة" },
        { key: "a2", label: "فتح نافذة", icon: Layers, onClick: () => setModal(true) },
      ]}
      details={<ReadField label="المنشئ">Super Admin</ReadField>}
      header={
        <FieldGrid>
          <FormField label="مركز العمل" required>
            <SearchableSelect
              value={sel}
              onChange={setSel}
              clearable
              options={[
                { value: "wc-1", label: "العصّارات", description: "WC-JUICE · محطة آلة" },
                { value: "wc-2", label: "خزانات الخلط", description: "WC-MIX · محطة آلة" },
                { value: "wc-3", label: "خط التعبئة", description: "WC-FILL · خط" },
                { value: "wc-9", label: "فرن التجفيف (غير نشط)", description: "WC-DRY", disabled: true },
              ]}
            />
          </FormField>
          <FormField label="الكمية" required error={num !== null && num <= 0 ? "القيمة يجب أن تكون أكبر من صفر" : null}>
            <NumberInput value={num} onChange={setNum} suffix="كغم" />
          </FormField>
          <FormField label="تاريخ البداية المخطط">
            <DateInput value={date} onChange={setDate} />
          </FormField>
          <ReadField label="تكلفة الوحدة">{formatUnitCost(3.319)}</ReadField>
        </FieldGrid>
      }
      tabs={[
        {
          key: "lines",
          label: "المواد",
          icon: Boxes,
          action: <Button size="sm" className="bg-brand text-brand-foreground">+ إضافة سطر</Button>,
          content: (
            <LinesGrid
              rows={lines}
              onChange={setLines}
              getRowId={(_, i) => String(i)}
              onAdd={() => setLines((l) => [...l, { item: "", qty: 0, cost: 0 }])}
              onPick={() => setModal(true)}
              columns={[
                { id: "item", header: "المادة", required: true, cell: (r) => r.item, edit: (r, _i, u) => <CellInput value={r.item} onChange={(e) => u({ item: e.target.value })} /> },
                { id: "qty", header: "الكمية", align: "end", cell: (r) => formatQty(r.qty), edit: (r, _i, u) => <CellInput dir="ltr" className="text-end" value={r.qty} onChange={(e) => u({ qty: Number(e.target.value) })} /> },
                { id: "cost", header: "التكلفة", align: "end", cell: (r) => formatUnitCost(r.cost) },
                { id: "total", header: "الإجمالي", align: "end", cell: (r) => formatAmount(r.qty * r.cost), sum: (r) => r.qty * r.cost },
              ]}
            />
          ),
        },
        {
          key: "acc",
          label: "المحاسبة",
          icon: Gauge,
          content: (
            <div className="p-4">
              <JournalEntryView
                entry={{
                  id: "je",
                  number: "JE-2026-000210",
                  date: "2026-12-15",
                  reference: "MO-2026-000014",
                  sourceType: "goodsIssue",
                  sourceId: "gi",
                  sourceNumber: "GI-2026-000031",
                  lines: [
                    { account: "1145", accountName: "إنتاج تحت التشغيل", debit: 1550, credit: 0 },
                    { account: "1141", accountName: "مخزون المواد الخام", debit: 0, credit: 1550 },
                  ],
                }}
              />
            </div>
          ),
        },
        {
          key: "tree",
          label: "الشجرة",
          icon: Layers,
          content: (
            <div className="p-4">
              <TreeView
                columns={["الكمية", "التكلفة"]}
                nodes={[
                  {
                    id: "r",
                    label: "عصير برتقال 250 مل",
                    cells: ["100 علبة", formatAmount(331.9)],
                    children: [
                      { id: "c1", label: "مركّز برتقال", cells: ["20 لتر", "160.00"], children: [{ id: "c11", label: "برتقال", cells: ["40 كغم", "120.00"] }] },
                      { id: "c2", label: "طقم تغليف", badge: <StatusBadge label="Phantom" tone="violet" dot={false} />, cells: ["100", "45.40"] },
                    ],
                  },
                ]}
              />
            </div>
          ),
        },
      ]}
    >
      <Section title="المؤشرات">
        <KPIGrid>
          <KPICard label="أوامر مُطلقة" value={12} icon={Factory} hint="3 بانتظار مواد" />
          <KPICard label="قيد التنفيذ" value={5} icon={Wrench} tone="warning" />
          <KPICard label="مُنتَجة بانتظار الإغلاق" value={2} icon={PackageCheck} tone="success" />
          <KPICard label="رصيد WIP" value={formatAmount(21.99)} icon={Gauge} tone="violet" />
          <KPICard label="استلامات اليوم" value={2} icon={Truck} tone="neutral" />
        </KPIGrid>
      </Section>

      <Section title="منتقيات البيانات المرجعية" action={<StatusBadge label={status} tone={status === "ready" ? "success" : "warning"} />}>
        <FieldGrid cols={3}>
          <FormField label="الصنف"><ItemSelect value={pick.item} onChange={setP("item")} /></FormField>
          <FormField label="الوحدة"><UomSelect itemId={pick.item} value={pick.uom} onChange={setP("uom")} /></FormField>
          <FormField label="المستودع"><WarehouseSelect value={pick.wh} onChange={setP("wh")} /></FormField>
          <FormField label="الموظف"><EmployeeSelect value={pick.emp} onChange={setP("emp")} clearable /></FormField>
          <FormField label="الحساب"><AccountSelect types={["expense"]} value={pick.acc} onChange={setP("acc")} /></FormField>
          <FormField label="مركز التكلفة"><CostCenterSelect value={pick.cc} onChange={setP("cc")} /></FormField>
        </FieldGrid>
      </Section>

      <Section title="DataTable" bodyClassName="p-0">
        <DataTable
          rows={demoRows}
          getRowId={(r) => r.id}
          selectable
          columns={[
            { id: "number", header: "الرقم", value: (r) => r.number, cell: (r) => <span className="font-mono text-xs font-semibold" dir="ltr">{r.number}</span> },
            { id: "product", header: "المنتج", value: (r) => r.product, groupable: true },
            { id: "qty", header: "الكمية", align: "end", value: (r) => r.qty, cell: (r) => formatQty(r.qty) },
            { id: "status", header: "الحالة", value: (r) => r.status, cell: (r) => <StatusBadge {...statusMap[r.status]} /> },
            { id: "cost", header: "التكلفة المخططة", align: "end", value: (r) => r.cost, cell: (r) => formatAmount(r.cost), sum: (r) => r.cost },
          ]}
        />
      </Section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Section title="ChipListEditor">
          <ChipListEditor
            value={chips}
            onChange={setChips}
            options={[
              { value: "emp-1", label: "أحمد" },
              { value: "emp-2", label: "علي" },
              { value: "emp-3", label: "سعد" },
              { value: "emp-4", label: "هدى" },
            ]}
          />
        </Section>
        <Section title="المرفقات">
          <Attachments value={atts} onChange={setAtts} userName="Super Admin" />
        </Section>
        <Section title="سجل التدقيق">
          <AuditTrail
            entries={[
              { id: "a1", entity: "po", entityId: "1", action: "create", label: "إنشاء الأمر", at: "2026-12-14T08:10:00", userId: "u", userName: "مصطفى العبيدي", role: "production_planner" },
              { id: "a2", entity: "po", entityId: "1", action: "release", label: "إطلاق الأمر", at: "2026-12-14T08:30:00", userId: "u", userName: "مصطفى العبيدي", role: "production_planner", details: "أمر فرعي MO-2026-000015 بـ 150 لتر" },
              { id: "a3", entity: "wc", entityId: "3", action: "edit", label: "تعديل سعر المركز", at: "2026-12-15T07:45:00", userId: "u", userName: "زينب الربيعي", role: "accountant", changes: [{ field: "تكلفة ساعة العامل", from: 20, to: 22 }] },
            ]}
          />
        </Section>
        <Section title="الحالات">
          <div className="grid grid-cols-2 gap-2">
            <EmptyState className="rounded-lg border py-6" />
            <ErrorState className="rounded-lg border py-6" onRetry={() => {}} />
          </div>
          <LoadingSkeleton rows={3} />
        </Section>
      </div>

      <Section title="ModuleScreensGrid">
        <ModuleScreensGrid
          screens={[
            { href: "/manufacturing/work-centers", title: "مراكز العمل", description: "أسعار الساعة والمعدات والموظفون", icon: Factory, metric: 3 },
            { href: "/manufacturing/confirmations", title: "تأكيدات العمليات", description: "التأكيد الجزئي والنهائي والصرف التلقائي", icon: ClipboardCheck, tone: "success" },
          ]}
        />
      </Section>

      <Section title="NotesEditor">
        <NotesEditor value={notes} onChange={setNotes} />
      </Section>

      <Modal open={modal} onOpenChange={setModal} title="اختيار من القائمة" description="نافذة تجريبية" footer={<Button onClick={() => setModal(false)}>تم</Button>}>
        <p className="text-sm">محتوى النافذة.</p>
      </Modal>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="حفظ المستند؟" description="سيُحفظ المستند كمسودة." onConfirm={() => {}} />
    </DocumentLayout>
  );
}
