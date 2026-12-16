"use client";

import { BookOpen, FileText, ListChecks, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ItemSelect, WarehouseSelect } from "@/components/common/entity-selects";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { MessageList } from "@/components/common/states";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { OrderLink, OrderStatusBadge } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { convert } from "@/lib/engine/explode";
import { isOpen, needQty } from "@/lib/engine/reservation";
import { coveredQty, dryRun, postIssue, STOCK_MSG, StockError, suggestIssue, type IssueDraft, type IssueLineDraft } from "@/lib/engine/stock-docs";
import { formatAmount, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useStockContext, useStockWorld } from "@/lib/store/stock";
import { useCan } from "@/lib/store/session";
import type { BatchUse } from "@/lib/types/inventory";
import type { OrderComponent } from "@/lib/types/manufacturing";
import { announce } from "./announce";
import { BatchDialog } from "./batch-dialog";

const L = labels.inventory;
const F = L.fields;

interface Row extends IssueLineDraft {
  key: string;
}

let rowSeq = 0;
const rowOf = (l: IssueLineDraft): Row => ({ ...l, key: `r${++rowSeq}` });

/** "صرف المواد": a goods issue against a production order, prefilled with the manual lines still to issue. */
export function IssueForm({ orderId: initialOrderId }: { orderId: string | null }) {
  const router = useRouter();
  const orders = useData((s) => s.productionOrders);
  const post = useData((s) => s.postGoodsIssue);
  const world = useStockWorld();
  const ctx = useStockContext();
  const lk = useLookups();
  const allowed = useCan("Inventory.GoodsIssue.Create");

  const [orderId, setOrderId] = useState<string | null>(initialOrderId);
  const [date, setDate] = useState(TODAY);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [short, setShort] = useState<{ lineId: string; qty: number }[]>([]);
  const [prefilled, setPrefilled] = useState<string | null>(null);
  const [batchRow, setBatchRow] = useState<number | null>(null);

  const order = orders.find((o) => o.id === orderId);
  // Prefill once per chosen order (adjust-state-during-render).
  if (ctx && order && prefilled !== order.id) {
    setPrefilled(order.id);
    const s = isOpen(order) ? suggestIssue(world, ctx, order.id) : { lines: [], short: [] };
    setRows(s.lines.map(rowOf));
    setShort(s.short);
  }

  const draft: IssueDraft | null = order ? { orderId: order.id, date, notes, source: "manual", lines: rows.map((r) => ({ componentLineId: r.componentLineId, itemId: r.itemId, qty: r.qty || 0, uomId: r.uomId, warehouseId: r.warehouseId, batches: r.batches, isSubstitute: r.isSubstitute })) } : null;
  const preview = useMemo(() => (draft && ctx ? dryRun(world, date, (w, m) => postIssue(w, ctx, draft, m)) : null), [draft && JSON.stringify(draft), world, ctx]); // eslint-disable-line react-hooks/exhaustive-deps

  const comp = (id: string | null) => (id ? order?.components.find((c) => c.id === id) : undefined);
  const itemName = (id: string) => lk.items.get(id)?.name ?? id;
  const unit = (id: string) => lk.uoms.get(id)?.name ?? "";
  const strict = order?.rules?.consumptionPolicy !== "flexible";

  /** What an original line still needs after the rows of this document (original units). */
  const leftOf = (l: OrderComponent) =>
    Math.max(0, needQty(l) - rows.filter((r) => r.componentLineId === l.id).reduce((s, r) => s + (r.isSubstitute ? (r.qty || 0) / (l.substitutes.find((x) => x.itemId === r.itemId)?.equivalentQty || 1) : r.qty || 0), 0));

  const manualLines = order ? order.components.filter((c) => c.issueMethod === "manual" && !c.substituteForLineId && !c.isUnplanned) : [];
  const addOptions = [
    ...manualLines.filter((l) => !rows.some((r) => r.componentLineId === l.id && !r.isSubstitute)).map((l) => ({ value: `o|${l.id}`, label: itemName(l.itemId) })),
    ...manualLines.flatMap((l) =>
      l.substitutes.filter((s) => !rows.some((r) => r.componentLineId === l.id && r.itemId === s.itemId)).map((s) => ({ value: `s|${l.id}|${s.itemId}`, label: `${itemName(s.itemId)} — ${F.substituteFor(itemName(l.itemId))}` })),
    ),
  ];
  const addLine = (v: string | null) => {
    if (!v || !order) return;
    const [kind, lineId, itemId] = v.split("|");
    const l = comp(lineId)!;
    if (kind === "o") setRows((rs) => [...rs, rowOf({ componentLineId: l.id, itemId: l.itemId, qty: Math.round(leftOf(l) * 1e6) / 1e6, uomId: l.uomId, warehouseId: l.issueWarehouseId, batches: null })]);
    else {
      const s = l.substitutes.find((x) => x.itemId === itemId)!;
      setRows((rs) => [...rs, rowOf({ componentLineId: l.id, itemId, qty: Math.round(leftOf(l) * s.equivalentQty * 1e6) / 1e6, uomId: s.uomId, warehouseId: l.issueWarehouseId, batches: null, isSubstitute: true })]);
    }
  };
  const addUnplanned = (itemId: string | null) => {
    const item = itemId ? lk.items.get(itemId) : undefined;
    if (!item || !order) return;
    setRows((rs) => [...rs, rowOf({ componentLineId: null, itemId: item.id, qty: 0, uomId: item.baseUomId, warehouseId: manualLines[0]?.issueWarehouseId ?? "wh-raw", batches: null })]);
  };

  const docLine = (i: number) => preview?.doc?.lines[i];
  const columns: LineColumn<Row>[] = [
    {
      id: "item",
      header: F.item,
      width: "220px",
      cell: (r) => {
        const l = comp(r.componentLineId);
        return (
          <span className="flex flex-col">
            <span className="font-medium">{itemName(r.itemId)}</span>
            <span className="text-[11px] text-muted-foreground">
              <span className="font-mono" dir="ltr">{lk.items.get(r.itemId)?.code}</span>
              {r.isSubstitute && l && <span className="ms-1.5 rounded bg-info-soft px-1 text-info">{F.substituteFor(itemName(l.itemId))}</span>}
              {!r.componentLineId && <span className="ms-1.5 rounded bg-warning-soft px-1 text-warning">{F.unplanned}</span>}
            </span>
          </span>
        );
      },
    },
    { id: "planned", header: F.planned, align: "end", cell: (r) => { const l = comp(r.componentLineId); return <span className="tabular-nums text-muted-foreground">{l && !r.isSubstitute ? formatQty(l.plannedQty) : "—"}</span>; } },
    { id: "issued", header: F.issued, align: "end", cell: (r) => { const l = comp(r.componentLineId); return <span className="tabular-nums text-muted-foreground">{l && !r.isSubstitute ? formatQty(coveredQty(l)) : "—"}</span>; } },
    {
      id: "qty",
      header: F.qty,
      align: "end",
      width: "130px",
      required: true,
      cell: (r) => <span className="tabular-nums">{formatQty(r.qty)}</span>,
      edit: (r, _i, update) => <NumberInput value={r.qty} min={0} onChange={(n) => update({ qty: n ?? 0, batches: null })} />,
    },
    { id: "uom", header: F.uom, cell: (r) => <span className="text-xs">{unit(r.uomId)}</span> },
    {
      id: "warehouse",
      header: F.warehouse,
      width: "170px",
      cell: (r) => lk.warehouses.get(r.warehouseId)?.name ?? r.warehouseId,
      edit: (r, _i, update) => <WarehouseSelect value={r.warehouseId} onChange={(v) => v && update({ warehouseId: v, batches: null })} />,
    },
    {
      id: "batches",
      header: F.batches,
      cell: (r, i) => {
        if (lk.items.get(r.itemId)?.tracking !== "batch") return <span className="text-xs text-muted-foreground">{L.noBatch}</span>;
        const uses = r.batches ?? docLine(i)?.batches ?? [];
        const codes = uses.map((u) => world.batches.find((b) => b.id === u.batchId)?.code ?? u.batchId);
        return (
          <button type="button" className="flex flex-col items-start text-start text-xs text-primary hover:underline" onClick={() => setBatchRow(i)}>
            <span className="font-mono" dir="ltr">{codes.join("، ") || L.pickBatches}</span>
            <span className="text-[10px] text-muted-foreground">{r.batches ? L.pickBatches : L.suggested}</span>
          </button>
        );
      },
    },
    { id: "unitCost", header: F.unitCost, align: "end", cell: (_r, i) => <span className="tabular-nums">{docLine(i) ? formatUnitCost(docLine(i)!.unitCost) : "—"}</span> },
    { id: "amount", header: F.amount, align: "end", sum: (r) => docLine(rows.indexOf(r))?.amount ?? 0, cell: (_r, i) => <span className="tabular-nums">{docLine(i) ? formatAmount(docLine(i)!.amount) : "—"}</span> },
  ];

  const onPost = () => {
    if (!draft) return;
    try {
      const res = post(draft);
      announce(res);
      router.push(`/inventory/goods-issues/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(L.postFailed, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  const openOrders = orders.filter(isOpen);
  const errors = preview?.errors ?? [];
  const br = batchRow !== null ? rows[batchRow] : null;
  const brItem = br ? lk.items.get(br.itemId) : undefined;
  const journal = preview?.doc && order ? toJournalEntry(preview.doc.journal, { id: "preview", type: "goodsIssue", number: "—", isCorrection: false }, lk.accounts) : null;

  return (
    <DocumentLayout
      title={L.newIssue}
      crumbs={[{ label: L.goodsIssues, href: "/inventory/goods-issues" }, { label: L.newIssue }]}
      closeHref={order ? `/manufacturing/production-orders/${order.id}` : "/inventory/goods-issues"}
      summary={preview?.doc ? [{ label: F.amount, value: formatAmount(preview.doc.amount), unit: labels.app.currency }] : undefined}
      primary={{ key: "post", label: L.post, icon: Send, onClick: onPost, disabledReason: !allowed ? labels.common.notAllowed : !order ? L.selectOrder : errors.length ? errors[0] : null }}
      banner={
        <div className="space-y-2">
          {order && !isOpen(order) && <MessageList items={[STOCK_MSG.orderNotOpen]} />}
          {short.length > 0 && <MessageList tone="warning" items={short.map((s) => `${itemName(comp(s.lineId)?.itemId ?? "")}: ${L.shortage(`${formatQty(s.qty)} ${unit(comp(s.lineId)?.uomId ?? "")}`)}`)} />}
          {order && rows.length > 0 && <MessageList title={L.errors} items={errors} />}
          {preview?.warnings && <MessageList tone="warning" items={preview.warnings} />}
        </div>
      }
      header={
        <FieldGrid>
          <FormField label={F.baseOrder} required>
            <SearchableSelect
              value={orderId}
              onChange={(v) => { setOrderId(v); setPrefilled(null); }}
              options={[...openOrders, ...(order && !isOpen(order) ? [order] : [])].map((o) => ({ value: o.id, label: `${o.number} — ${itemName(o.productItemId)}` }))}
              placeholder={L.selectOrder}
            />
          </FormField>
          <FormField label={F.date} required>
            <DateInput value={date} onChange={setDate} />
          </FormField>
          <ReadField label={F.source}>{L.sources.manual}</ReadField>
          {order && (
            <ReadField label={labels.productionOrders.fields.status}>
              <span className="inline-flex items-center gap-2">
                <OrderLink id={order.id} number={order.number} />
                <OrderStatusBadge status={order.status} />
              </span>
            </ReadField>
          )}
          {order && <ReadField label={labels.productionOrders.tabs.rules}>{strict ? L.policyStrict(order.rules?.issueTolerancePct ?? 0) : L.policyFlexible}</ReadField>}
        </FieldGrid>
      }
      tabs={[
        {
          key: "lines",
          label: L.tabs.lines,
          icon: ListChecks,
          content: (
            <div>
              {rows.length === 0 && <p className="border-b p-6 text-center text-sm text-muted-foreground">{order ? L.nothingToIssue : L.selectOrder}</p>}
              <LinesGrid<Row> rows={rows} columns={columns} getRowId={(r) => r.key} onChange={allowed ? setRows : undefined} readOnly={!allowed} empty={<p className="p-6 text-center text-sm text-muted-foreground">{order ? L.nothingToIssue : L.selectOrder}</p>} />
              {order && allowed && (
                <div className="flex flex-wrap items-center gap-3 border-t px-3 py-2.5">
                  {addOptions.length > 0 && (
                    <SearchableSelect className="w-72" value={null} onChange={addLine} options={addOptions} placeholder={`+ ${L.addSubstitute} / ${labels.common.addLine}`} />
                  )}
                  {!strict && <ItemSelect className="w-64" value={null} onChange={addUnplanned} placeholder={`+ ${L.addUnplanned}`} />}
                </div>
              )}
            </div>
          ),
        },
        {
          key: "accounting",
          label: L.tabs.accounting,
          icon: BookOpen,
          content: <div className="p-4"><JournalEntryView lines={journal?.lines} note={journal ? undefined : errors[0]} /></div>,
        },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4"><NotesEditor value={notes} onChange={setNotes} label={L.tabs.notes} /></div> },
      ]}
    >
      {br && brItem && order && (
        <BatchDialog
          key={br.key}
          open
          onOpenChange={(o) => !o && setBatchRow(null)}
          item={brItem}
          warehouseId={br.warehouseId}
          qty={Math.round(convert(brItem, br.qty || 0, br.uomId, brItem.baseUomId) * 1e6) / 1e6}
          unit={unit(brItem.baseUomId)}
          value={br.batches ?? docLine(batchRow!)?.batches ?? []}
          batches={world.batches}
          orders={world.orders}
          orderId={order.id}
          pinnedBatchId={comp(br.componentLineId)?.pinnedBatchId}
          date={date}
          onApply={(uses: BatchUse[] | null) => setRows((rs) => rs.map((r, j) => (j === batchRow ? { ...r, batches: uses } : r)))}
        />
      )}
    </DocumentLayout>
  );
}

