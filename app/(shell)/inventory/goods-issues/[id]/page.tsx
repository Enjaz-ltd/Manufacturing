"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { BookOpen, FileText, History, ListChecks } from "lucide-react";
import { useMemo } from "react";
import { ReadField } from "@/components/common/form-field";
import { TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { CorrectionBadge, IssueLink, IssueSourceBadge } from "@/components/inventory/stock-badges";
import { useStockDocActions } from "@/components/inventory/stock-doc-actions";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { auditFor } from "@/lib/audit";
import { formatAmount, formatDate, formatDateTime, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry } from "@/lib/store/stock";
import type { GoodsIssueLine } from "@/lib/types/inventory";

const L = labels.inventory;
const F = L.fields;

export default function GoodsIssueDetail() {
  const { id } = useParams<{ id: string }>();
  const status = useData((s) => s.status);
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  const confirmations = useData((s) => s.confirmations);
  const orders = useData((s) => s.productionOrders);
  const batches = useData((s) => s.batches);
  const audit = useData((s) => s.audit);
  const lk = useLookups();
  const doc = issues.find((g) => g.id === id);
  const entries = useMemo(() => auditFor(audit, "goodsIssue", id), [audit, id]);
  const actions = useStockDocActions(doc ? { type: "issue", doc } : null);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!doc) return <RecordNotFound backHref="/inventory/goods-issues" backLabel={labels.common.backToList} />;

  const order = orders.find((o) => o.id === doc.productionOrderId);
  const corrects = doc.correctsId ? issues.find((g) => g.id === doc.correctsId) : undefined;
  const correctedBy = doc.correctedById ? issues.find((g) => g.id === doc.correctedById) : undefined;
  const trigger = doc.triggeredBy ? receipts.find((r) => r.number === doc.triggeredBy) : undefined;
  const triggerConf = doc.triggeredBy ? confirmations.find((c) => c.number === doc.triggeredBy) : undefined;
  const itemName = (i: string) => lk.items.get(i)?.name ?? i;
  const sign = doc.isCorrection ? -1 : 1;

  const columns: LineColumn<GoodsIssueLine>[] = [
    {
      id: "item",
      header: F.item,
      cell: (l) => (
        <span className="flex flex-col">
          <span className="font-medium">{itemName(l.itemId)}</span>
          <span className="text-[11px] text-muted-foreground">
            <span className="font-mono" dir="ltr">{lk.items.get(l.itemId)?.code}</span>
            {l.substituteForItemId && <span className="ms-1.5 rounded bg-info-soft px-1 text-info">{F.substituteFor(itemName(l.substituteForItemId))}</span>}
            {order?.components.find((c) => c.id === l.componentLineId)?.isUnplanned && <span className="ms-1.5 rounded bg-warning-soft px-1 text-warning">{F.unplanned}</span>}
          </span>
        </span>
      ),
    },
    { id: "qty", header: F.qty, align: "end", cell: (l) => <span className="tabular-nums">{formatQty(sign * l.qty)}</span> },
    { id: "uom", header: F.uom, cell: (l) => <span className="text-xs">{lk.uoms.get(l.uomId)?.name}</span> },
    { id: "warehouse", header: F.warehouse, cell: (l) => lk.warehouses.get(l.warehouseId)?.name ?? l.warehouseId },
    {
      id: "batches",
      header: F.batches,
      cell: (l) =>
        l.batches.length ? (
          <span className="flex flex-col font-mono text-xs" dir="ltr">
            {l.batches.map((u) => (
              <span key={u.batchId}>
                {batches.find((b) => b.id === u.batchId)?.code ?? u.batchId} × {formatQty(u.qty)}
              </span>
            ))}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{L.noBatch}</span>
        ),
    },
    {
      id: "layers",
      header: F.layers,
      hidden: true,
      cell: (l) => <span className="text-xs tabular-nums">{l.layers.map((x) => `${formatQty(x.qty)} × ${formatUnitCost(x.unitCost)}`).join(" + ") || "—"}</span>,
    },
    { id: "unitCost", header: F.unitCost, align: "end", cell: (l) => <span className="tabular-nums">{formatUnitCost(l.unitCost)}</span> },
    { id: "amount", header: F.amount, align: "end", sum: (l) => sign * l.amount, cell: (l) => <span className="tabular-nums">{formatAmount(sign * l.amount)}</span> },
  ];

  return (
    <DocumentLayout
      title={L.goodsIssue}
      crumbs={[{ label: L.goodsIssues, href: "/inventory/goods-issues" }, { label: doc.number }]}
      status={
        <span className="inline-flex items-center gap-2">
          <IssueSourceBadge status={doc.source} />
          <CorrectionBadge doc={doc} />
        </span>
      }
      subtitle={<span className="font-mono" dir="ltr">{doc.number}</span>}
      summary={[
        { label: F.lines, value: doc.lines.length },
        { label: F.amount, value: formatAmount(sign * doc.amount), unit: labels.app.currency },
      ]}
      closeHref="/inventory/goods-issues"
      actions={actions.menu}
      header={
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReadField label={F.number}><span className="font-mono" dir="ltr">{doc.number}</span></ReadField>
          <ReadField label={F.date}>{formatDate(doc.date)}</ReadField>
          <ReadField label={F.baseOrder}>{order ? <OrderLink id={order.id} number={order.number} /> : "—"}</ReadField>
          <ReadField label={F.triggeredBy}>
            {trigger ? (
              <Link href={`/inventory/goods-receipts/${trigger.id}`} className="font-mono text-xs text-primary hover:underline" dir="ltr">{trigger.number}</Link>
            ) : triggerConf ? (
              <Link href={`/manufacturing/confirmations/${triggerConf.id}`} className="font-mono text-xs text-primary hover:underline" dir="ltr">{triggerConf.number}</Link>
            ) : doc.source === "backflush" ? (
              L.triggeredByConfirmation
            ) : (
              "—"
            )}
          </ReadField>
          {corrects && <ReadField label={F.corrects}><IssueLink id={corrects.id} number={corrects.number} /></ReadField>}
          {correctedBy && <ReadField label={F.correctedBy}><IssueLink id={correctedBy.id} number={correctedBy.number} /></ReadField>}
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
          content: <div className="p-4"><JournalEntryView entry={toJournalEntry(doc.journal, { id: doc.id, type: "goodsIssue", number: doc.number, isCorrection: doc.isCorrection }, lk.accounts)} /></div>,
        },
        { key: "notes", label: L.tabs.notes, icon: FileText, content: <div className="p-4">{doc.notes ? <NotesEditor value={doc.notes} readOnly label={L.tabs.notes} /> : <EmptyState icon={FileText} title={labels.common.none} body={null} />}</div> },
        { key: "audit", label: L.tabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      {actions.dialogs}
    </DocumentLayout>
  );
}
