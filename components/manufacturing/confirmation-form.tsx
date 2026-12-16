"use client";

import { BookOpen, ClipboardList, FileText, PackageMinus, Send, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmployeeSelect } from "@/components/common/entity-selects";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { TabCount } from "@/components/common/simple-table";
import { EmptyState, MessageList } from "@/components/common/states";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { announce } from "@/components/inventory/announce";
import { Input } from "@/components/ui/input";
import { TODAY } from "@/lib/clock";
import { confirmLimit, isFirstOnCenter, previewConfirmation, suggestConfirmation, workOrderOf, type ConfirmationDraft } from "@/lib/engine/confirmation";
import { isOpen } from "@/lib/engine/reservation";
import { StockError } from "@/lib/engine/stock-docs";
import { formatAmount, formatHours, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan } from "@/lib/store/session";
import { toJournalEntry, useConfContext, useConfWorld } from "@/lib/store/stock";
import type { ConfirmationEmployee } from "@/lib/types/manufacturing";
import { QualityFields } from "./quality-fields";

const C = labels.confirmations;
const F = C.fields;

interface EmpRow extends ConfirmationEmployee {
  key: string;
}
let rowSeq = 0;

/** "تأكيد عملية": a confirmation of a ready / in-progress work order, prefilled with the rest of the quantity. */
export function ConfirmationForm({ orderId: initialOrder, seq: initialSeq }: { orderId: string | null; seq: number | null }) {
  const router = useRouter();
  const world = useConfWorld();
  const ctx = useConfContext();
  const post = useData((s) => s.postConfirmation);
  const lk = useLookups();
  const allowed = useCan("Manufacturing.Confirmations.Create");
  const [pick, setPick] = useState<{ orderId: string | null; seq: number | null }>({ orderId: initialOrder, seq: initialSeq });
  const [draft, setDraft] = useState<ConfirmationDraft | null>(null);
  const [emps, setEmps] = useState<EmpRow[]>([]);
  const [prefilled, setPrefilled] = useState<string | null>(null);

  const order = world.orders.find((o) => o.id === pick.orderId);
  const openWos = order && isOpen(order) ? order.workOrders.filter((w) => w.status === "ready" || w.status === "in_progress") : [];
  const seq = pick.seq ?? (openWos.length === 1 ? openWos[0].seq : null);
  const wo = order && seq !== null ? workOrderOf(order, seq) : undefined;
  const wc = wo ? ctx?.workCenters.find((c) => c.id === wo.workCenterId) : undefined;
  const form = wo?.qualityFormId ? lk.qualityForms.get(wo.qualityFormId) : undefined;

  // Prefill once per chosen work order (adjust-state-during-render).
  const key = order && wo ? `${order.id}:${wo.seq}` : null;
  if (ctx && key !== prefilled) {
    setPrefilled(key);
    if (order && wo && (wo.status === "ready" || wo.status === "in_progress")) {
      setDraft(suggestConfirmation(world, ctx, order.id, wo.seq, TODAY));
      setEmps([]);
    } else setDraft(null);
  }

  const full: ConfirmationDraft | null = draft ? { ...draft, employees: emps.map((e) => ({ employeeId: e.employeeId, hours: e.hours || 0 })) } : null;
  const fullKey = JSON.stringify(full);
  const preview = useMemo(() => (full && ctx ? previewConfirmation(world, ctx, full) : null), [fullKey, world, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<ConfirmationDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const itemName = (id: string) => lk.items.get(id)?.name ?? id;
  const errors = preview?.errors ?? [];
  const doc = preview?.doc;
  const firstOnCenter = order && wc ? isFirstOnCenter(world, order, wc.id) : false;
  const limit = order && wo ? confirmLimit(order, wo) : 0;

  const onPost = () => {
    if (!full) return;
    try {
      const res = post(full);
      announce(res);
      router.push(`/manufacturing/confirmations/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(C.errorsTitle, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  const allowedIds = wc?.allowedEmployees.map((a) => a.employeeId) ?? [];
  const empColumns: LineColumn<EmpRow>[] = [
    {
      id: "employee",
      header: F.employee,
      width: "280px",
      required: true,
      cell: (r) => lk.employees.get(r.employeeId)?.name ?? "—",
      edit: (r, _i, update) => <EmployeeSelect value={r.employeeId || null} allowedIds={allowedIds} onChange={(v) => update({ employeeId: v ?? "" })} />,
    },
    { id: "job", header: F.jobTitle, cell: (r) => <span className="text-xs text-muted-foreground">{lk.employees.get(r.employeeId)?.jobTitle ?? ""}</span> },
    {
      id: "hours",
      header: F.hours,
      align: "end",
      width: "140px",
      required: true,
      sum: (r) => r.hours || 0,
      sumFormat: (n) => formatHours(n),
      cell: (r) => <span className="tabular-nums">{formatHours(r.hours)}</span>,
      edit: (r, _i, update) => <NumberInput value={r.hours} min={0} decimals={2} onChange={(n) => update({ hours: n ?? 0 })} />,
    },
  ];

  const bf = preview?.backflush;
  const journal = doc ? toJournalEntry(doc.journal, { id: "preview", type: "confirmation", number: "—", isCorrection: false }, lk.accounts, lk.costCenters) : null;
  const openOrders = world.orders.filter((o) => isOpen(o) && o.workOrders.some((w) => w.status === "ready" || w.status === "in_progress"));

  return (
    <DocumentLayout
      title={C.newConfirmation}
      crumbs={[{ label: C.newConfirmation }]}
      closeHref={order ? `/manufacturing/production-orders/${order.id}` : "/manufacturing/work-orders"}
      summary={doc ? [{ label: F.labor, value: formatAmount(doc.laborAmount) }, { label: F.machine, value: formatAmount(doc.machineAmount) }, { label: F.total, value: formatAmount(doc.amount), unit: labels.app.currency }] : undefined}
      primary={{ key: "post", label: C.post, icon: Send, onClick: onPost, disabledReason: !allowed ? labels.common.notAllowed : !full ? C.pickWorkOrder : errors.length ? errors[0] : null }}
      banner={
        <div className="space-y-2">
          {order && wo && !draft && <MessageList items={[C.cantConfirm]} />}
          {full && errors.length > 0 && <MessageList title={C.errorsTitle} items={errors} />}
          {preview && preview.warnings.length > 0 && <MessageList tone="warning" title={C.warningsTitle} items={preview.warnings} />}
        </div>
      }
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.order} required>
              <SearchableSelect
                value={pick.orderId}
                onChange={(v) => setPick({ orderId: v, seq: null })}
                options={[...openOrders, ...(order && !openOrders.includes(order) ? [order] : [])].map((o) => ({ value: o.id, label: `${o.number} — ${itemName(o.productItemId)}` }))}
                placeholder={C.pickWorkOrder}
              />
            </FormField>
            <FormField label={F.workOrder} required>
              <SearchableSelect
                value={seq !== null ? String(seq) : null}
                onChange={(v) => setPick((p) => ({ ...p, seq: v ? Number(v) : null }))}
                options={(order?.workOrders ?? []).map((w) => ({ value: String(w.seq), label: `${w.seq} — ${w.name}`, description: labels.productionOrders.workOrderStatuses[w.status], disabled: !(w.status === "ready" || w.status === "in_progress") }))}
                placeholder={order && !openWos.length ? C.noOpenWorkOrders : C.pickWorkOrder}
                disabled={!order}
              />
            </FormField>
            <ReadField label={F.center}>{wc?.name ?? "—"}</ReadField>
            <FormField label={F.date} required>
              <DateInput value={draft?.date ?? TODAY} onChange={(d) => set({ date: d })} disabled={!draft} />
            </FormField>
          </FieldGrid>
          {draft && order && wo && (
            <FieldGrid>
              <FormField label={F.type} required>
                <SearchableSelect value={draft.type} onChange={(v) => v && set({ type: v as ConfirmationDraft["type"], cleanupH: v === "partial" ? 0 : draft.cleanupH || (wc ? Math.round((wc.cleanupMinutes / 60) * 100) / 100 : 0) })} options={[{ value: "partial", label: C.types.partial }, { value: "final", label: C.types.final }]} />
              </FormField>
              <FormField label={F.good} hint={C.limitHint(formatQty(limit), formatQty(wo.actual.good + wo.actual.scrap))}>
                <NumberInput value={draft.goodQty} min={0} onChange={(n) => set({ goodQty: n ?? 0 })} />
              </FormField>
              <FormField label={F.scrap}>
                <NumberInput value={draft.scrapQty} min={0} onChange={(n) => set({ scrapQty: n ?? 0 })} />
              </FormField>
              <FormField label={F.scrapReason}>
                <Input value={draft.scrapReason ?? ""} onChange={(e) => set({ scrapReason: e.target.value })} disabled={!draft.scrapQty} />
              </FormField>
              <FormField label={F.setupH} hint={firstOnCenter ? C.setupSuggested : C.setupCharged}>
                <NumberInput value={draft.setupH} min={0} decimals={2} onChange={(n) => set({ setupH: n ?? 0 })} />
              </FormField>
              <FormField label={F.machineH}>
                <NumberInput value={draft.machineH} min={0} decimals={2} onChange={(n) => set({ machineH: n ?? 0 })} />
              </FormField>
              <FormField label={F.cleanupH} hint={C.cleanupFinalOnly}>
                <NumberInput value={draft.cleanupH} min={0} decimals={2} onChange={(n) => set({ cleanupH: n ?? 0 })} disabled={draft.type === "partial"} />
              </FormField>
              <ReadField label={F.rate}>
                <span className="tabular-nums">{wc ? C.rates(formatUnitCost(wc.laborRatePerHour), formatUnitCost(wc.machineRatePerHour)) : "—"}</span>
              </ReadField>
            </FieldGrid>
          )}
        </div>
      }
      tabs={[
        {
          key: "employees",
          label: C.docTabs.employees,
          icon: Users,
          badge: <TabCount n={emps.length} />,
          content: (
            <div>
              <p className="border-b px-3 py-2 text-xs text-muted-foreground">{wc ? (wc.defaultWorkers === 0 ? C.employeesOptional : allowedIds.length ? C.allowedOnly(allowedIds.length) : C.anyEmployee) : C.pickWorkOrder}</p>
              <LinesGrid<EmpRow>
                rows={emps}
                columns={empColumns}
                getRowId={(r) => r.key}
                onChange={allowed && draft ? setEmps : undefined}
                onAdd={allowed && draft ? () => setEmps((es) => [...es, { key: `e${++rowSeq}`, employeeId: "", hours: 0 }]) : undefined}
                readOnly={!allowed || !draft}
                empty={<p className="p-6 text-center text-sm text-muted-foreground">{C.noEmployees}</p>}
              />
            </div>
          ),
        },
        {
          key: "quality",
          label: C.docTabs.quality,
          icon: ClipboardList,
          content: <div className="p-4">{form && draft ? <QualityFields form={form} value={draft.qualityResult ?? null} onChange={(v) => set({ qualityResult: v })} requireAll={draft.type === "final"} /> : <EmptyState icon={ClipboardList} title={C.noQualityForm} body={null} />}</div>,
        },
        {
          key: "backflush",
          label: C.docTabs.backflush,
          icon: PackageMinus,
          badge: <TabCount n={bf?.lines.length ?? 0} />,
          content: (
            <div>
              <p className="border-b px-3 py-2 text-xs text-muted-foreground">{C.backflushNote}</p>
              {bf ? (
                <LinesGrid
                  rows={bf.lines}
                  getRowId={(l) => l.id}
                  readOnly
                  columns={[
                    { id: "item", header: labels.inventory.fields.item, cell: (l) => <span className="font-medium">{itemName(l.itemId)}</span> },
                    { id: "qty", header: labels.inventory.fields.qty, align: "end", cell: (l) => <span className="tabular-nums">{formatQty(l.qty)} {lk.uoms.get(l.uomId)?.name}</span> },
                    { id: "warehouse", header: labels.inventory.fields.warehouse, cell: (l) => lk.warehouses.get(l.warehouseId)?.name ?? l.warehouseId },
                    { id: "batches", header: labels.inventory.fields.batches, cell: (l) => <span className="font-mono text-xs" dir="ltr">{l.batches.map((u) => `${world.batches.find((b) => b.id === u.batchId)?.code ?? u.batchId} × ${formatQty(u.qty)}`).join("، ") || "—"}</span> },
                    { id: "unitCost", header: labels.inventory.fields.unitCost, align: "end", cell: (l) => <span className="tabular-nums">{formatUnitCost(l.unitCost)}</span> },
                    { id: "amount", header: labels.inventory.fields.amount, align: "end", sum: (l) => l.amount, cell: (l) => <span className="tabular-nums">{formatAmount(l.amount)}</span> },
                  ]}
                />
              ) : (
                <EmptyState icon={PackageMinus} title={C.noBackflush} body={null} />
              )}
            </div>
          ),
        },
        {
          key: "accounting",
          label: C.docTabs.accounting,
          icon: BookOpen,
          content: (
            <div className="space-y-3 p-4">
              {wc && <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{C.ratesFixed(formatUnitCost(wc.laborRatePerHour), formatUnitCost(wc.machineRatePerHour))}</p>}
              {doc && wc && (
                <div className="grid gap-1 text-xs tabular-nums text-muted-foreground sm:grid-cols-2">
                  <span>{F.labor}: {C.costFormula.labor(formatQty(doc.laborH, 2), formatQty(doc.setupH + doc.cleanupH, 2), doc.defaultWorkers, formatUnitCost(doc.laborRate))} = <b className="text-foreground">{formatAmount(doc.laborAmount)}</b></span>
                  <span>{F.machine}: {C.costFormula.machine(formatQty(doc.machineH, 2), formatQty(doc.setupH + doc.cleanupH, 2), formatUnitCost(doc.machineRate))} = <b className="text-foreground">{formatAmount(doc.machineAmount)}</b></span>
                </div>
              )}
              <JournalEntryView lines={journal?.lines} note={journal ? undefined : errors[0]} />
            </div>
          ),
        },
        { key: "notes", label: C.docTabs.notes, icon: FileText, content: <div className="p-4"><NotesEditor value={draft?.notes ?? ""} onChange={(n) => set({ notes: n })} label={C.docTabs.notes} /></div> },
      ]}
    />
  );
}
