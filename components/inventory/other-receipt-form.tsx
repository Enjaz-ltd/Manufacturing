"use client";

import { BookOpen, FileText, ListChecks, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ItemSelect, WarehouseSelect } from "@/components/common/entity-selects";
import { DateInput, FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { MessageList } from "@/components/common/states";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { Input } from "@/components/ui/input";
import { TODAY } from "@/lib/clock";
import { dryRun, postOtherReceipt, StockError, type OtherReceiptDraft, type OtherReceiptLineDraft } from "@/lib/engine/stock-docs";
import { formatAmount, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useStockContext, useStockWorld } from "@/lib/store/stock";
import { useCan } from "@/lib/store/session";
import { announce } from "./announce";
import { BatchInputFields } from "./batch-input";

const L = labels.inventory;
const F = L.fields;

interface Row extends OtherReceiptLineDraft {
  key: string;
}
let seq = 0;
const emptyRow = (): Row => ({ key: `o${++seq}`, itemId: "", qty: 0, warehouseId: "wh-raw", unitCost: 0, batch: null });

/**
 * A simplified purchase receipt (Dr inventory / Cr suppliers 2110), to try automatic reservation (RS-1).
 * The purchasing module itself is out of scope.
 */
export function OtherReceiptForm() {
  const router = useRouter();
  const post = useData((s) => s.postOtherReceipt);
  const world = useStockWorld();
  const ctx = useStockContext();
  const lk = useLookups();
  const allowed = useCan("Inventory.OtherReceipt.Create");

  const [date, setDate] = useState(TODAY);
  const [sourceRef, setSourceRef] = useState("");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>(() => [emptyRow()]);

  const draft: OtherReceiptDraft = { date, sourceRef, notes, lines: rows.filter((r) => r.itemId).map((r) => ({ itemId: r.itemId, qty: r.qty, warehouseId: r.warehouseId, unitCost: r.unitCost, batch: r.batch })) };
  const draftKey = JSON.stringify(draft);
  const preview = useMemo(() => (ctx ? dryRun(world, date, (w, m) => postOtherReceipt(w, ctx, JSON.parse(draftKey) as OtherReceiptDraft, m)) : null), [draftKey, world, ctx, date]);
  const errors = preview?.errors ?? [];

  const columns: LineColumn<Row>[] = [
    { id: "item", header: F.item, width: "240px", required: true, cell: (r) => lk.items.get(r.itemId)?.name, edit: (r, _i, update) => <ItemSelect value={r.itemId || null} onChange={(v) => { const it = v ? lk.items.get(v) : undefined; update({ itemId: v ?? "", batch: it?.tracking === "batch" ? { code: "", productionDate: date, expiryDate: null } : null }); }} /> },
    { id: "qty", header: F.qty, align: "end", width: "120px", required: true, cell: (r) => formatQty(r.qty), edit: (r, _i, update) => <NumberInput value={r.qty} min={0} onChange={(n) => update({ qty: n ?? 0 })} /> },
    { id: "uom", header: F.uom, cell: (r) => <span className="text-xs">{lk.uoms.get(lk.items.get(r.itemId)?.baseUomId ?? "")?.name}</span> },
    { id: "warehouse", header: F.warehouse, width: "170px", cell: (r) => lk.warehouses.get(r.warehouseId)?.name, edit: (r, _i, update) => <WarehouseSelect value={r.warehouseId} onChange={(v) => v && update({ warehouseId: v })} /> },
    { id: "unitCost", header: F.unitCost, align: "end", width: "120px", cell: (r) => formatAmount(r.unitCost), edit: (r, _i, update) => <NumberInput value={r.unitCost} min={0} decimals={4} onChange={(n) => update({ unitCost: n ?? 0 })} /> },
    {
      id: "batch",
      header: F.batchCode,
      cell: (r) => <span className="font-mono text-xs" dir="ltr">{r.batch?.code}</span>,
      edit: (r, _i, update) => { const it = lk.items.get(r.itemId); return it?.tracking === "batch" ? <BatchInputFields compact item={it} value={r.batch} onChange={(b) => update({ batch: b })} /> : <span className="text-xs text-muted-foreground">{L.noBatch}</span>; },
    },
    { id: "amount", header: F.amount, align: "end", sum: (r) => Math.round(r.qty * r.unitCost * 100) / 100, cell: (r) => <span className="tabular-nums">{formatAmount(r.qty * r.unitCost)}</span> },
  ];

  const onPost = () => {
    try {
      const res = post(draft);
      announce(res);
      router.push(`/inventory/goods-receipts/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(L.postFailed, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  const journal = preview?.doc ? toJournalEntry(preview.doc.journal, { id: "preview", type: "goodsReceipt", number: "—", isCorrection: false }, lk.accounts) : null;
  const touched = rows.some((r) => r.itemId);

  return (
    <DocumentLayout
      title={L.newOther}
      crumbs={[{ label: L.goodsReceipts, href: "/inventory/goods-receipts" }, { label: L.newOther }]}
      closeHref="/inventory/goods-receipts"
      summary={preview?.doc ? [{ label: F.amount, value: formatAmount(preview.doc.amount), unit: labels.app.currency }] : undefined}
      primary={{ key: "post", label: L.post, icon: Send, onClick: onPost, disabledReason: !allowed ? labels.common.notAllowed : errors.length ? errors[0] : null }}
      banner={
        <div className="space-y-2">
          <MessageList tone="info" items={[L.otherHint]} />
          {touched && <MessageList title={L.errors} items={errors} />}
        </div>
      }
      header={
        <FieldGrid>
          <FormField label={F.date} required>
            <DateInput value={date} onChange={setDate} />
          </FormField>
          <FormField label={F.sourceRef}>
            <Input value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} />
          </FormField>
          <ReadField label={F.kind}>{L.kinds.other_receipt}</ReadField>
        </FieldGrid>
      }
      tabs={[
        { key: "lines", label: L.tabs.lines, icon: ListChecks, content: <LinesGrid rows={rows} columns={columns} getRowId={(r) => r.key} onChange={allowed ? setRows : undefined} onAdd={() => setRows((rs) => [...rs, emptyRow()])} /> },
        { key: "accounting", label: L.tabs.accounting, icon: BookOpen, content: <div className="p-4"><JournalEntryView lines={journal?.lines} note={journal ? undefined : errors[0]} /></div> },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4"><NotesEditor value={notes} onChange={setNotes} label={L.tabs.notes} /></div> },
      ]}
    />
  );
}
