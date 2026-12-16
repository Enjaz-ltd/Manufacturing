"use client";

import { BookOpen, FileText, ListChecks, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { MessageList } from "@/components/common/states";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { OrderLink, OrderStatusBadge } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { dryRun, postReturn, returnSource, StockError, suggestReturn, type ReturnDraft, type ReturnLineDraft } from "@/lib/engine/stock-docs";
import { formatAmount, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useStockContext, useStockWorld } from "@/lib/store/stock";
import { useCan } from "@/lib/store/session";
import { announce } from "./announce";

const L = labels.inventory;
const F = L.fields;
const RETURNABLE = ["released", "in_progress", "produced"];

/** "إرجاع مواد زائدة" (RT-1 … RT-4): back to the issued batches at the original issue cost. */
export function ReturnForm({ orderId: initialOrderId }: { orderId: string | null }) {
  const router = useRouter();
  const orders = useData((s) => s.productionOrders);
  const post = useData((s) => s.postComponentReturn);
  const world = useStockWorld();
  const ctx = useStockContext();
  const lk = useLookups();
  const allowed = useCan("Inventory.ComponentReturn.Create");

  const [orderId, setOrderId] = useState<string | null>(initialOrderId);
  const [date, setDate] = useState(TODAY);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<ReturnLineDraft[]>([]);
  const [prefilled, setPrefilled] = useState<string | null>(null);

  const order = orders.find((o) => o.id === orderId);
  if (order && prefilled !== order.id) {
    setPrefilled(order.id);
    setRows(RETURNABLE.includes(order.status) ? suggestReturn(world, order.id) : []);
  }

  const draft: ReturnDraft | null = order ? { orderId: order.id, date, notes, lines: rows } : null;
  const preview = useMemo(() => (draft && ctx ? dryRun(world, date, (w, m) => postReturn(w, ctx, draft, m)) : null), [draft && JSON.stringify(draft), world, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = preview?.doc ?? null;

  const comp = (id: string) => order?.components.find((c) => c.id === id);
  const itemName = (id: string) => lk.items.get(id)?.name ?? id;
  const docLine = (lineId: string) => doc?.lines.find((l) => l.componentLineId === lineId);

  const columns: LineColumn<ReturnLineDraft>[] = [
    {
      id: "item",
      header: F.item,
      cell: (r) => {
        const l = comp(r.componentLineId)!;
        const original = l.substituteForLineId ? comp(l.substituteForLineId) : undefined;
        return (
          <span className="flex flex-col">
            <span className="font-medium">{itemName(l.itemId)}</span>
            <span className="text-[11px] text-muted-foreground">
              <span className="font-mono" dir="ltr">{lk.items.get(l.itemId)?.code}</span>
              {original && <span className="ms-1.5 rounded bg-info-soft px-1 text-info">{F.substituteFor(itemName(original.itemId))}</span>}
            </span>
          </span>
        );
      },
    },
    { id: "issued", header: F.issued, align: "end", cell: (r) => <span className="tabular-nums text-muted-foreground">{formatQty(comp(r.componentLineId)!.issuedQty)}</span> },
    { id: "returned", header: F.returned, align: "end", cell: (r) => <span className="tabular-nums text-muted-foreground">{formatQty(comp(r.componentLineId)!.returnedQty)}</span> },
    { id: "max", header: F.maxReturn, align: "end", cell: (r) => { const l = comp(r.componentLineId)!; return <span className="tabular-nums">{formatQty(l.issuedQty - l.returnedQty)}</span>; } },
    { id: "qty", header: F.qty, align: "end", width: "130px", cell: (r) => formatQty(r.qty), edit: (r, _i, update) => <NumberInput value={r.qty} min={0} onChange={(n) => update({ qty: n ?? 0 })} /> },
    { id: "uom", header: F.uom, cell: (r) => <span className="text-xs">{lk.uoms.get(comp(r.componentLineId)!.uomId)?.name}</span> },
    {
      id: "source",
      header: F.batches,
      cell: (r) => {
        const src = returnSource(world, r.componentLineId);
        const uses = docLine(r.componentLineId)?.batches ?? src.batches;
        return (
          <span className="flex flex-col text-xs">
            <span>{src.warehouseId ? lk.warehouses.get(src.warehouseId)?.name : "—"}</span>
            {uses.length > 0 && <span className="font-mono text-muted-foreground" dir="ltr">{uses.map((u) => world.batches.find((b) => b.id === u.batchId)?.code).join("، ")}</span>}
          </span>
        );
      },
    },
    { id: "unitCost", header: F.unitCost, align: "end", cell: (r) => <span className="tabular-nums" title={L.returnCost}>{formatUnitCost(returnSource(world, r.componentLineId).unitCost)}</span> },
    { id: "amount", header: F.amount, align: "end", sum: (r) => docLine(r.componentLineId)?.amount ?? 0, cell: (r) => <span className="tabular-nums">{docLine(r.componentLineId) ? formatAmount(docLine(r.componentLineId)!.amount) : "—"}</span> },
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

  const anyQty = rows.some((r) => r.qty > 0);
  const errors = preview?.errors ?? [];
  const journal = doc ? toJournalEntry(doc.journal, { id: "preview", type: "goodsReceipt", number: "—", isCorrection: false }, lk.accounts) : null;

  return (
    <DocumentLayout
      title={L.newReturn}
      crumbs={[{ label: L.goodsReceipts, href: "/inventory/goods-receipts" }, { label: L.newReturn }]}
      closeHref={order ? `/manufacturing/production-orders/${order.id}` : "/inventory/goods-receipts"}
      summary={doc ? [{ label: F.amount, value: formatAmount(doc.amount), unit: labels.app.currency }] : undefined}
      primary={{ key: "post", label: L.post, icon: Send, onClick: onPost, disabledReason: !allowed ? labels.common.notAllowed : !order ? L.selectOrder : errors.length ? errors[0] : null }}
      banner={order && (anyQty || !RETURNABLE.includes(order.status)) ? <MessageList title={L.errors} items={errors} /> : undefined}
      header={
        <FieldGrid>
          <FormField label={F.baseOrder} required>
            <SearchableSelect
              value={orderId}
              onChange={(v) => { setOrderId(v); setPrefilled(null); }}
              options={orders.filter((o) => RETURNABLE.includes(o.status) || o.id === orderId).map((o) => ({ value: o.id, label: `${o.number} — ${itemName(o.productItemId)}` }))}
              placeholder={L.selectOrder}
            />
          </FormField>
          <FormField label={F.date} required>
            <DateInput value={date} onChange={setDate} />
          </FormField>
          <ReadField label={F.kind}>{L.kinds.component_return}</ReadField>
          {order && (
            <ReadField label={labels.productionOrders.fields.status}>
              <span className="inline-flex items-center gap-2">
                <OrderLink id={order.id} number={order.number} />
                <OrderStatusBadge status={order.status} />
              </span>
            </ReadField>
          )}
        </FieldGrid>
      }
      tabs={[
        {
          key: "lines",
          label: L.tabs.lines,
          icon: ListChecks,
          content: (
            <div>
              {rows.length === 0 && <p className="border-b p-6 text-center text-sm text-muted-foreground">{order ? L.nothingToReturn : L.selectOrder}</p>}
              <LinesGrid rows={rows} columns={columns} getRowId={(r) => r.componentLineId} onChange={allowed ? setRows : undefined} canRemove={() => false} />
            </div>
          ),
        },
        { key: "accounting", label: L.tabs.accounting, icon: BookOpen, content: <div className="p-4"><JournalEntryView lines={journal?.lines} note={journal ? undefined : errors[0]} /></div> },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4"><NotesEditor value={notes} onChange={setNotes} label={L.tabs.notes} /></div> },
      ]}
    />
  );
}
