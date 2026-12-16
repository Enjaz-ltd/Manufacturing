"use client";

import { BookOpen, FileText, PackageCheck, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { WarehouseSelect } from "@/components/common/entity-selects";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { MessageList } from "@/components/common/states";
import { DocumentLayout, Section } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { OrderLink, OrderStatusBadge } from "@/components/manufacturing/order-badges";
import { Checkbox } from "@/components/ui/checkbox";
import { TODAY } from "@/lib/clock";
import { isOpen } from "@/lib/engine/reservation";
import { dryRun, postReceipt, STOCK_MSG, StockError, suggestReceipt, type ReceiptDraft, type ReceiptLineDraft } from "@/lib/engine/stock-docs";
import { formatAmount, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useStockContext, useStockWorld } from "@/lib/store/stock";
import { useCan } from "@/lib/store/session";
import type { GoodsIssue, GoodsIssueLine } from "@/lib/types/inventory";
import { announce } from "./announce";
import { BatchInputFields } from "./batch-input";

const L = labels.inventory;
const F = L.fields;

/** "استلام إنتاج" (GR-1 … GR-8): product, by-products, batch, last receipt, and the backflush it posts. */
export function ReceiptForm({ orderId: initialOrderId }: { orderId: string | null }) {
  const router = useRouter();
  const orders = useData((s) => s.productionOrders);
  const post = useData((s) => s.postProductionReceipt);
  const world = useStockWorld();
  const ctx = useStockContext();
  const lk = useLookups();
  const allowed = useCan("Inventory.ProductionReceipt.Create");

  const [orderId, setOrderId] = useState<string | null>(initialOrderId);
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [prefilled, setPrefilled] = useState<string | null>(null);

  const order = orders.find((o) => o.id === orderId);
  if (ctx && order && prefilled !== order.id) {
    setPrefilled(order.id);
    setDraft(isOpen(order) ? suggestReceipt(world, ctx, order.id, TODAY) : null);
  }
  const set = (patch: Partial<ReceiptDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const preview = useMemo(() => (draft && ctx ? dryRun(world, draft.date, (w, m) => postReceipt(w, ctx, draft, m)) : null), [draft, world, ctx]);
  const doc = preview?.doc ?? null;
  const backflush = preview?.related.find((d): d is GoodsIssue => "source" in d);

  const itemName = (id: string) => lk.items.get(id)?.name ?? id;
  const product = order ? lk.items.get(order.productItemId) : undefined;
  const unit = order ? lk.uoms.get(order.uomId)?.name ?? "" : "";
  const max = order ? order.qty * (1 + (order.rules?.overproductionPct ?? 0) / 100) : 0;
  const lastWo = order?.workOrders[order.workOrders.length - 1];
  const lastGood = lastWo && lastWo.actual.good + lastWo.actual.scrap > 0 ? lastWo.actual.good : null;

  const bpColumns: LineColumn<ReceiptLineDraft>[] = [
    { id: "item", header: F.item, cell: (r) => <span className="font-medium">{itemName(r.itemId)}</span> },
    { id: "qty", header: F.qty, align: "end", width: "130px", cell: (r) => formatQty(r.qty), edit: (r, _i, update) => <NumberInput value={r.qty} min={0} onChange={(n) => update({ qty: n ?? 0 })} /> },
    { id: "uom", header: F.uom, cell: (r) => <span className="text-xs">{lk.uoms.get(order?.byProducts.find((b) => b.itemId === r.itemId)?.uomId ?? "")?.name}</span> },
    { id: "warehouse", header: F.warehouse, width: "170px", cell: (r) => lk.warehouses.get(r.warehouseId)?.name, edit: (r, _i, update) => <WarehouseSelect value={r.warehouseId} onChange={(v) => v && update({ warehouseId: v })} /> },
    {
      id: "batch",
      header: F.batchCode,
      cell: (r) => (lk.items.get(r.itemId)?.tracking === "batch" ? <span className="font-mono text-xs" dir="ltr">{r.batch?.code}</span> : <span className="text-xs text-muted-foreground">{L.noBatch}</span>),
      edit: (r, _i, update) => (lk.items.get(r.itemId)?.tracking === "batch" ? <BatchInputFields compact item={lk.items.get(r.itemId)!} value={r.batch} onChange={(b) => update({ batch: b })} /> : <span className="text-xs text-muted-foreground">{L.noBatch}</span>),
    },
    { id: "amount", header: F.amount, align: "end", sum: (r) => doc?.lines.find((l) => l.role === "by_product" && l.itemId === r.itemId)?.amount ?? 0, cell: (r) => { const l = doc?.lines.find((x) => x.role === "by_product" && x.itemId === r.itemId); return <span className="tabular-nums">{l ? formatAmount(l.amount) : "—"}</span>; } },
  ];

  const bfColumns: LineColumn<GoodsIssueLine>[] = [
    { id: "item", header: F.item, cell: (l) => itemName(l.itemId) },
    { id: "qty", header: F.qty, align: "end", cell: (l) => <span className="tabular-nums">{formatQty(l.qty)} <span className="text-xs text-muted-foreground">{lk.uoms.get(l.uomId)?.name}</span></span> },
    { id: "warehouse", header: F.warehouse, cell: (l) => lk.warehouses.get(l.warehouseId)?.name },
    { id: "amount", header: F.amount, align: "end", sum: (l) => l.amount, cell: (l) => <span className="tabular-nums">{formatAmount(l.amount)}</span> },
  ];

  const onPost = () => {
    if (!draft) return;
    try {
      const res = post(draft);
      announce(res);
      router.push(`/inventory/goods-receipts/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(L.postFailed, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  const errors = preview?.errors ?? [];
  const productLine = doc?.lines.find((l) => l.role === "product");
  const journal = doc ? toJournalEntry(doc.journal, { id: "preview", type: "goodsReceipt", number: "—", isCorrection: false }, lk.accounts) : null;
  const bfJournal = backflush ? toJournalEntry(backflush.journal, { id: "preview-bf", type: "goodsIssue", number: "—", isCorrection: false }, lk.accounts) : null;

  return (
    <DocumentLayout
      title={L.newReceipt}
      crumbs={[{ label: L.goodsReceipts, href: "/inventory/goods-receipts" }, { label: L.newReceipt }]}
      closeHref={order ? `/manufacturing/production-orders/${order.id}` : "/inventory/goods-receipts"}
      summary={doc ? [{ label: F.amount, value: formatAmount(doc.amount), unit: labels.app.currency }] : undefined}
      primary={{ key: "post", label: L.post, icon: Send, onClick: onPost, disabledReason: !allowed ? labels.common.notAllowed : !draft ? L.selectOrder : errors.length ? errors[0] : null }}
      banner={
        <div className="space-y-2">
          {order && !isOpen(order) && <MessageList items={[STOCK_MSG.orderNotOpen]} />}
          {draft && <MessageList title={L.errors} items={errors} />}
          {preview?.warnings && <MessageList tone="warning" items={preview.warnings} />}
        </div>
      }
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.baseOrder} required>
              <SearchableSelect
                value={orderId}
                onChange={(v) => { setOrderId(v); setPrefilled(null); }}
                options={[...orders.filter(isOpen), ...(order && !isOpen(order) ? [order] : [])].map((o) => ({ value: o.id, label: `${o.number} — ${itemName(o.productItemId)}` }))}
                placeholder={L.selectOrder}
              />
            </FormField>
            {draft && (
              <FormField label={F.date} required>
                <DateInput value={draft.date} onChange={(d) => set({ date: d })} />
              </FormField>
            )}
            {order && (
              <ReadField label={labels.productionOrders.fields.status}>
                <span className="inline-flex items-center gap-2">
                  <OrderLink id={order.id} number={order.number} />
                  <OrderStatusBadge status={order.status} />
                </span>
              </ReadField>
            )}
            {order && <ReadField label={F.product}>{itemName(order.productItemId)}</ReadField>}
          </FieldGrid>
          {order && (
            <FieldGrid>
              <ReadField label={F.orderQty}>{formatQty(order.qty)} {unit}</ReadField>
              <ReadField label={F.received}>{formatQty(order.receivedQty)} {unit}</ReadField>
              <ReadField label={F.maxReceipt}>{formatQty(max)} {unit}</ReadField>
              <ReadField label={F.lastGood}>{lastGood != null ? `${formatQty(lastGood)} ${unit}` : "—"}</ReadField>
            </FieldGrid>
          )}
          {draft && product && (
            <FieldGrid>
              <FormField label={F.qty} required>
                <NumberInput value={draft.qty} min={0} suffix={unit} onChange={(n) => set({ qty: n ?? 0, isLastReceipt: !!order && order.receivedQty + (n ?? 0) >= order.qty - 1e-9 })} />
              </FormField>
              <FormField label={F.warehouse} required>
                <WarehouseSelect value={draft.warehouseId} onChange={(v) => v && set({ warehouseId: v })} />
              </FormField>
              <BatchInputFields item={product} value={draft.batch} onChange={(b) => set({ batch: b })} />
            </FieldGrid>
          )}
          {draft && (
            <label className="flex items-start gap-2.5 rounded-xl border bg-surface px-4 py-3">
              <Checkbox checked={draft.isLastReceipt} onCheckedChange={(v) => set({ isLastReceipt: !!v })} className="mt-0.5" />
              <span className="space-y-0.5">
                <span className="block text-sm font-semibold">{F.lastReceipt}</span>
                <span className="block text-xs text-muted-foreground">{F.lastReceiptHint}</span>
              </span>
            </label>
          )}
        </div>
      }
      tabs={[
        {
          key: "lines",
          label: L.tabs.lines,
          icon: PackageCheck,
          content: (
            <div className="space-y-4 p-4">
              {productLine && (
                <ReadField label={F.unitCost}>
                  <span className="tabular-nums">{formatQty(productLine.qty)} × {formatUnitCost(productLine.amount / (productLine.qty || 1))} = {formatAmount(productLine.amount)}</span>
                </ReadField>
              )}
              {draft && draft.byProducts.length > 0 && (
                <Section title={F.byProducts}>
                  <LinesGrid rows={draft.byProducts} columns={bpColumns} getRowId={(r) => r.itemId} onChange={allowed ? (rows) => set({ byProducts: rows }) : undefined} canRemove={() => false} />
                </Section>
              )}
              {backflush && (
                <Section title={L.backflushOnReceipt(backflush.lines.length)}>
                  <LinesGrid rows={backflush.lines} columns={bfColumns} getRowId={(l) => l.id} readOnly />
                </Section>
              )}
              {!draft && <p className="p-6 text-center text-sm text-muted-foreground">{L.selectOrder}</p>}
            </div>
          ),
        },
        {
          key: "accounting",
          label: L.tabs.accounting,
          icon: BookOpen,
          content: (
            <div className="space-y-6 p-4">
              <JournalEntryView lines={journal?.lines} note={journal ? undefined : errors[0]} />
              {bfJournal && <JournalEntryView lines={bfJournal.lines} title={`${labels.journal.title} — ${L.sources.backflush}`} />}
            </div>
          ),
        },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4"><NotesEditor value={draft?.notes ?? ""} onChange={(n) => set({ notes: n })} label={L.tabs.notes} /></div> },
      ]}
    />
  );
}
