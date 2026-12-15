"use client";

import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ItemSelect, WarehouseSelect } from "@/components/common/entity-selects";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { DocumentLayout } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import { Input } from "@/components/ui/input";
import { TODAY } from "@/lib/clock";
import { activeBomsOf, ORDER_MSG, validateOrderDraft, type OrderDraft } from "@/lib/engine/orders";
import { buildSnapshot } from "@/lib/engine/release";
import { formatAmount, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useReleaseContext } from "@/lib/store/orders";
import { useCan } from "@/lib/store/session";
import type { OrderPriority, ProductionOrder } from "@/lib/types/manufacturing";

const L = labels.productionOrders;
const F = L.fields;

function draftOf(o: ProductionOrder): OrderDraft {
  return {
    id: o.id,
    productItemId: o.productItemId,
    bomId: o.bomId,
    qty: o.qty,
    uomId: o.uomId,
    plannedStart: o.plannedStart,
    plannedEnd: o.plannedEnd,
    priority: o.priority,
    receiptWarehouseId: o.receiptWarehouseId,
    source: o.source === "sales_order" ? "sales_order" : "manual",
    salesOrderRef: o.salesOrderRef,
    notes: o.notes,
  };
}

export function OrderForm({ original }: { original?: ProductionOrder }) {
  const router = useRouter();
  const state = useData();
  const save = useData((s) => s.saveOrder);
  const ctx = useReleaseContext();
  const lk = useLookups();
  const isNew = !original;
  const allowed = useCan(isNew ? "Manufacturing.ProductionOrders.Create" : "Manufacturing.ProductionOrders.Edit");
  const locked = !!original && original.status !== "draft"; // PO-13
  const ro = !allowed || locked;
  const settings = state.settings!;
  const [draft, setDraft] = useState<OrderDraft>(() =>
    original
      ? draftOf(original)
      : { productItemId: "", bomId: "", qty: 0, uomId: "", plannedStart: TODAY, plannedEnd: TODAY, priority: "normal", receiptWarehouseId: settings.defaultReceiptWarehouseId, source: "manual", salesOrderRef: null, notes: "" },
  );
  const [submitted, setSubmitted] = useState(false);

  const vctx = { boms: state.boms, items: state.reference!.items, warehouses: state.reference!.warehouses };
  const all = validateOrderDraft(draft, vctx);
  // "Required" after the first save attempt; rule errors at once.
  const errors = submitted ? all : Object.fromEntries(Object.entries(all).filter(([, m]) => m !== ORDER_MSG.required));
  const set = <K extends keyof OrderDraft>(k: K, v: OrderDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const boms = draft.productItemId ? activeBomsOf(state.boms, draft.productItemId) : [];
  const bom = boms.find((b) => b.id === draft.bomId);
  const product = lk.items.get(draft.productItemId);
  const uomOptions = product ? [product.baseUomId, ...product.uoms.map((u) => u.uomId).filter((u) => u !== product.baseUomId)].map((u) => ({ value: u, label: lk.uoms.get(u)?.name ?? u })) : [];

  // ST-2: the BOM header wins over the order; the setting is the fallback.
  const pickProduct = (id: string | null) => {
    const list = id ? activeBomsOf(state.boms, id) : [];
    const b = list[0];
    const item = id ? lk.items.get(id) : undefined;
    setDraft((d) => ({ ...d, productItemId: id ?? "", bomId: b?.id ?? "", uomId: b?.uomId ?? item?.baseUomId ?? "", receiptWarehouseId: b?.receiptWarehouseId ?? settings.defaultReceiptWarehouseId }));
  };
  const pickBom = (id: string | null) => {
    const b = boms.find((x) => x.id === id);
    setDraft((d) => ({ ...d, bomId: id ?? "", uomId: b?.uomId ?? d.uomId, receiptWarehouseId: b?.receiptWarehouseId ?? d.receiptWarehouseId }));
  };

  const uomError = !!all.uomId;
  const estimate = useMemo(() => {
    const b = ctx?.boms.find((x) => x.id === draft.bomId);
    if (!ctx || !b || b.status !== "active" || !(draft.qty > 0) || uomError) return null;
    try {
      // Only id, qty and unit are read by the snapshot.
      return buildSnapshot({ id: "preview", qty: draft.qty, uomId: draft.uomId } as ProductionOrder, b, ctx).plannedCost;
    } catch {
      return null;
    }
  }, [ctx, draft.bomId, draft.qty, draft.uomId, uomError]);

  const onSave = () => {
    setSubmitted(true);
    if (Object.keys(validateOrderDraft(draft, vctx)).length) {
      toast.error(labels.overheadRates.fixErrors);
      return;
    }
    const id = save(draft);
    toast.success(isNew ? L.created : L.saved);
    router.push(`/manufacturing/production-orders/${id}`);
  };

  return (
    <DocumentLayout
      title={isNew ? L.new : `${original!.number}`}
      crumbs={isNew ? [{ label: L.new }] : [{ label: original!.number, href: `/manufacturing/production-orders/${original!.id}` }, { label: labels.common.edit }]}
      closeHref={original ? `/manufacturing/production-orders/${original.id}` : "/manufacturing/production-orders"}
      summary={estimate ? [{ label: L.cost.total, value: formatAmount(estimate.totals.total) }, { label: F.unitCost, value: formatUnitCost(estimate.unitCost), unit: labels.app.currency }] : undefined}
      primary={{ key: "save", label: labels.common.save, icon: Save, onClick: onSave, disabledReason: !allowed ? labels.common.notAllowed : locked ? L.actions.onlyDraft : null }}
      banner={
        ro ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{locked ? L.actions.onlyDraft : labels.common.notAllowed}</div>
        ) : (
          <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">{L.draftNote}</div>
        )
      }
      header={
        <div className="space-y-4">
          <FieldGrid>
            {!isNew && <ReadField label={F.number}><span className="font-mono" dir="ltr">{original!.number}</span></ReadField>}
            <ReadField label={F.date}>{original?.date ?? TODAY}</ReadField>
            <FormField label={F.product} required error={errors.productItemId}>
              <ItemSelect value={draft.productItemId || null} onChange={pickProduct} disabled={ro} invalid={!!errors.productItemId} filter={(i) => i.category === "finished" || i.category === "semi"} />
            </FormField>
            <FormField label={F.bom} required error={errors.bomId} hint={bom?.isDefault ? L.defaultBomHint : undefined}>
              <SearchableSelect
                value={draft.bomId || null}
                onChange={pickBom}
                disabled={ro || !draft.productItemId}
                invalid={!!errors.bomId}
                options={boms.map((b) => ({ value: b.id, label: `${b.code} · v${b.version}${b.isDefault ? ` (${labels.boms.defaultBadge})` : ""}`, description: b.name }))}
              />
            </FormField>
            <FormField label={F.qty} required error={errors.qty}>
              <NumberInput value={draft.qty || null} onChange={(v) => set("qty", v ?? 0)} decimals={3} disabled={ro} invalid={!!errors.qty} />
            </FormField>
            <FormField label={F.uom} required error={errors.uomId}>
              <SearchableSelect value={draft.uomId || null} onChange={(v) => set("uomId", v ?? "")} options={uomOptions} disabled={ro || !product} invalid={!!errors.uomId} />
            </FormField>
            <FormField label={F.plannedStart} required error={errors.plannedStart}>
              <DateInput value={draft.plannedStart} onChange={(v) => set("plannedStart", v)} disabled={ro} invalid={!!errors.plannedStart} />
            </FormField>
            <FormField label={F.plannedEnd} required error={errors.plannedEnd}>
              <DateInput value={draft.plannedEnd} onChange={(v) => set("plannedEnd", v)} disabled={ro} invalid={!!errors.plannedEnd} />
            </FormField>
            <FormField label={F.priority} required>
              <SearchableSelect value={draft.priority} onChange={(v) => v && set("priority", v as OrderPriority)} options={Object.entries(L.priorities).map(([value, label]) => ({ value, label }))} disabled={ro} />
            </FormField>
            <FormField label={F.receiptWarehouse} required error={errors.receiptWarehouseId} hint={bom?.receiptWarehouseId ? L.receiptFromBom : L.receiptHint}>
              <WarehouseSelect value={draft.receiptWarehouseId || null} onChange={(v) => set("receiptWarehouseId", v ?? "")} disabled={ro || !!bom?.receiptWarehouseId} invalid={!!errors.receiptWarehouseId} />
            </FormField>
            <FormField label={F.source} required>
              <SearchableSelect
                value={draft.source}
                onChange={(v) => v && setDraft((d) => ({ ...d, source: v as OrderDraft["source"], salesOrderRef: v === "sales_order" ? d.salesOrderRef : null }))}
                options={[{ value: "manual", label: L.sources.manual }, { value: "sales_order", label: L.sources.sales_order }]}
                disabled={ro}
              />
            </FormField>
            {draft.source === "sales_order" ? (
              <FormField label={F.salesOrderRef} required error={errors.salesOrderRef} hint={L.salesOrderHint}>
                <Input dir="ltr" className="text-end font-mono" placeholder="SO-2026-000000" value={draft.salesOrderRef ?? ""} disabled={ro} aria-invalid={!!errors.salesOrderRef || undefined} onChange={(e) => set("salesOrderRef", e.target.value)} />
              </FormField>
            ) : (
              <div />
            )}
          </FieldGrid>
          <NotesEditor value={draft.notes} onChange={(v) => set("notes", v)} readOnly={ro} label={F.notes} />
        </div>
      }
    />
  );
}
