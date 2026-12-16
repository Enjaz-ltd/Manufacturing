"use client";

import { useParams } from "next/navigation";
import { BookOpen, FileText, History, ListChecks } from "lucide-react";
import { useMemo } from "react";
import { ReadField } from "@/components/common/form-field";
import { StatusBadge } from "@/components/common/status-badge";
import { TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { CorrectionBadge, IssueLink, ReceiptKindBadge, ReceiptLink } from "@/components/inventory/stock-badges";
import { useStockDocActions } from "@/components/inventory/stock-doc-actions";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { auditFor } from "@/lib/audit";
import { formatAmount, formatDate, formatDateTime, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry } from "@/lib/store/stock";
import type { GoodsReceiptLine } from "@/lib/types/inventory";

const L = labels.inventory;
const F = L.fields;

export default function GoodsReceiptDetail() {
  const { id } = useParams<{ id: string }>();
  const status = useData((s) => s.status);
  const receipts = useData((s) => s.goodsReceipts);
  const issues = useData((s) => s.goodsIssues);
  const orders = useData((s) => s.productionOrders);
  const batches = useData((s) => s.batches);
  const audit = useData((s) => s.audit);
  const lk = useLookups();
  const doc = receipts.find((r) => r.id === id);
  const entries = useMemo(() => auditFor(audit, "goodsReceipt", id), [audit, id]);
  const actions = useStockDocActions(doc ? { type: "receipt", doc } : null);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!doc) return <RecordNotFound backHref="/inventory/goods-receipts" backLabel={labels.common.backToList} />;

  const order = doc.productionOrderId ? orders.find((o) => o.id === doc.productionOrderId) : undefined;
  const corrects = doc.correctsId ? receipts.find((r) => r.id === doc.correctsId) : undefined;
  const correctedBy = doc.correctedById ? receipts.find((r) => r.id === doc.correctedById) : undefined;
  const backflush = doc.backflushIssueId ? issues.find((g) => g.id === doc.backflushIssueId) : undefined;
  const sign = doc.isCorrection ? -1 : 1;
  const itemName = (i: string) => lk.items.get(i)?.name ?? i;

  const columns: LineColumn<GoodsReceiptLine>[] = [
    {
      id: "item",
      header: F.item,
      cell: (l) => (
        <span className="flex flex-col">
          <span className="font-medium">{itemName(l.itemId)}</span>
          <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">{lk.items.get(l.itemId)?.code}</span>
        </span>
      ),
    },
    { id: "role", header: F.kind, cell: (l) => <StatusBadge label={L.roles[l.role]} tone={l.role === "product" ? "success" : l.role === "by_product" ? "violet" : "neutral"} /> },
    { id: "qty", header: F.qty, align: "end", cell: (l) => <span className="tabular-nums">{formatQty(sign * l.qty)}</span> },
    { id: "uom", header: F.uom, cell: (l) => <span className="text-xs">{lk.uoms.get(l.uomId)?.name}</span> },
    { id: "warehouse", header: F.warehouse, cell: (l) => lk.warehouses.get(l.warehouseId)?.name ?? l.warehouseId },
    {
      id: "batches",
      header: F.batches,
      cell: (l) =>
        l.batches.length ? (
          <span className="flex flex-col font-mono text-xs" dir="ltr">
            {l.batches.map((u) => {
              const b = batches.find((x) => x.id === u.batchId);
              return (
                <span key={u.batchId}>
                  {b?.code ?? u.batchId} × {formatQty(u.qty)}
                  {b?.expiryDate && <span className="ms-1 text-muted-foreground">({formatDate(b.expiryDate)})</span>}
                </span>
              );
            })}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{L.noBatch}</span>
        ),
    },
    { id: "unitCost", header: F.unitCost, align: "end", cell: (l) => <span className="tabular-nums">{formatUnitCost(l.qty ? l.amount / l.qty : 0)}</span> },
    { id: "amount", header: F.amount, align: "end", sum: (l) => sign * l.amount, cell: (l) => <span className="tabular-nums">{formatAmount(sign * l.amount)}</span> },
  ];

  return (
    <DocumentLayout
      title={L.goodsReceipt}
      crumbs={[{ label: L.goodsReceipts, href: "/inventory/goods-receipts" }, { label: doc.number }]}
      status={
        <span className="inline-flex items-center gap-2">
          <ReceiptKindBadge status={doc.kind} />
          {doc.isLastReceipt && <StatusBadge label={F.lastShort} tone="success" />}
          <CorrectionBadge doc={doc} />
        </span>
      }
      subtitle={<span className="font-mono" dir="ltr">{doc.number}</span>}
      summary={[
        { label: F.lines, value: doc.lines.length },
        { label: F.amount, value: formatAmount(sign * doc.amount), unit: labels.app.currency },
      ]}
      closeHref="/inventory/goods-receipts"
      actions={actions.menu}
      header={
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReadField label={F.number}><span className="font-mono" dir="ltr">{doc.number}</span></ReadField>
          <ReadField label={F.date}>{formatDate(doc.date)}</ReadField>
          <ReadField label={F.base}>{order ? <OrderLink id={order.id} number={order.number} /> : doc.sourceRef || "—"}</ReadField>
          {backflush && <ReadField label={L.sources.backflush}><IssueLink id={backflush.id} number={backflush.number} /></ReadField>}
          {corrects && <ReadField label={F.corrects}><ReceiptLink id={corrects.id} number={corrects.number} /></ReadField>}
          {correctedBy && <ReadField label={F.correctedBy}><ReceiptLink id={correctedBy.id} number={correctedBy.number} /></ReadField>}
          <ReadField label={F.postedBy}>{doc.postedBy}</ReadField>
          <ReadField label={F.postedAt}>{formatDateTime(doc.postedAt)}</ReadField>
        </div>
      }
      tabs={[
        { key: "lines", label: L.tabs.lines, icon: ListChecks, badge: <TabCount n={doc.lines.length} />, content: <LinesGrid rows={doc.lines} columns={columns} getRowId={(l) => l.id} readOnly /> },
        {
          key: "accounting",
          label: L.tabs.accounting,
          icon: BookOpen,
          content: <div className="p-4"><JournalEntryView entry={toJournalEntry(doc.journal, { id: doc.id, type: "goodsReceipt", number: doc.number, isCorrection: doc.isCorrection }, lk.accounts)} /></div>,
        },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4">{doc.notes ? <NotesEditor value={doc.notes} readOnly label={L.tabs.notes} /> : <EmptyState icon={FileText} title={labels.common.none} body={null} />}</div> },
        { key: "audit", label: L.tabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      {actions.dialogs}
    </DocumentLayout>
  );
}
