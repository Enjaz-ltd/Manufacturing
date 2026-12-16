"use client";

import { useParams } from "next/navigation";
import { ArchiveRestore, BookOpen, Calculator, FileText, History, Scale, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { ReadField } from "@/components/common/form-field";
import { TabCount } from "@/components/common/simple-table";
import { LoadingSkeleton, MessageList } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { ClosingLink, ClosingSection, ClosingStatusBadge, closingState, CostComparisonTable, OverheadLinesTable, SettlementView, VarianceAmount, VarianceTable, WipMovementTable } from "@/components/manufacturing/closing-parts";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { ReopenOrderDialog } from "@/components/manufacturing/reopen-order-dialog";
import { auditFor } from "@/lib/audit";
import { netVariance, reopenBlocker } from "@/lib/engine/closing";
import { formatAmount, formatDate, formatDateTime, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useClosingContext, useClosingWorld } from "@/lib/store/stock";

const K = labels.closings;
const F = K.fields;

export default function ClosingDetail() {
  const { id } = useParams<{ id: string }>();
  const status = useData((s) => s.status);
  const audit = useData((s) => s.audit);
  const world = useClosingWorld();
  const ctx = useClosingContext();
  const lk = useLookups();
  const [open, setOpen] = useState(false);
  const entries = useMemo(() => auditFor(audit, "closing", id), [audit, id]);
  const doc = world.closings.find((c) => c.id === id);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!doc) return <RecordNotFound backHref="/manufacturing/closings" backLabel={labels.common.backToList} />;

  const order = world.orders.find((o) => o.id === doc.productionOrderId);
  const product = lk.items.get(doc.productItemId);
  const unit = order ? lk.uoms.get(order.uomId)?.name : "";
  const corrects = doc.correctsId ? world.closings.find((c) => c.id === doc.correctsId) : undefined;
  const correctedBy = doc.correctedById ? world.closings.find((c) => c.id === doc.correctedById) : undefined;
  const blocker = ctx ? reopenBlocker(world, ctx, doc.id) : null;
  const account = order ? (lk.warehouses.get(order.receiptWarehouseId)?.inventoryAccount ?? "") : "";

  return (
    <DocumentLayout
      title={K.docTitle}
      crumbs={[{ label: doc.number }]}
      status={<ClosingStatusBadge status={closingState(doc)} />}
      subtitle={<span className="font-mono" dir="ltr">{doc.number}</span>}
      summary={[
        { label: F.actualOverhead, value: formatAmount(doc.actualOverhead) },
        { label: F.difference, value: formatAmount(doc.wipBeforeClose) },
        { label: F.scrap, value: formatAmount(doc.settlement.scrap) },
        { label: F.netVariance, value: formatAmount(netVariance(doc)), unit: labels.app.currency },
      ]}
      closeHref="/manufacturing/closings"
      actions={doc.isCorrection ? [] : [{ key: "reopen", label: K.reopen.action, icon: ArchiveRestore, perm: "Manufacturing.ProductionOrders.Reopen", destructive: true, onClick: () => setOpen(true), disabledReason: blocker }]}
      banner={
        doc.isCorrection ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">
            {K.reopen.correctionOf} {corrects && <ClosingLink id={corrects.id} number={corrects.number} />}
          </div>
        ) : undefined
      }
      header={
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReadField label={F.number}><span className="font-mono" dir="ltr">{doc.number}</span></ReadField>
          <ReadField label={F.date}>{formatDate(doc.date)}</ReadField>
          <ReadField label={F.order}>{order ? <OrderLink id={order.id} number={order.number} /> : "—"}</ReadField>
          <ReadField label={F.product}>{product?.name ?? doc.productItemId}</ReadField>
          <ReadField label={F.method}>{K.methods[doc.costMethod]}</ReadField>
          <ReadField label={F.received}><span className="tabular-nums">{formatQty(doc.receivedQty)} {unit}</span></ReadField>
          <ReadField label={F.scrapQty}><span className="tabular-nums">{formatQty(doc.scrapQty)}</span></ReadField>
          <ReadField label={F.targetQty}><span className="tabular-nums">{formatQty(doc.targetQty)}</span></ReadField>
          {correctedBy && <ReadField label={K.reopen.correctedBy}><ClosingLink id={correctedBy.id} number={correctedBy.number} /></ReadField>}
          <ReadField label={labels.inventory.fields.postedBy}>{doc.postedBy}</ReadField>
          <ReadField label={labels.inventory.fields.postedAt}>{formatDateTime(doc.postedAt)}</ReadField>
          {doc.notes && <ReadField label={F.notes}>{doc.notes}</ReadField>}
        </div>
      }
      tabs={[
        {
          key: "summary",
          label: K.docTabs.summary,
          icon: FileText,
          content: (
            <div className="space-y-5 p-4">
              {doc.warnings.length > 0 && <MessageList tone="warning" title={K.dialog.warnings} items={doc.warnings} />}
              <ClosingSection title={K.cost.title} aside={K.cost.targetHint(formatQty(doc.targetQty))}>
                <CostComparisonTable rows={doc.costRows} />
              </ClosingSection>
              <ClosingSection title={K.wip.title}>
                <WipMovementTable movements={doc.wipMovements} overhead={doc.actualOverhead} total={doc.wipBeforeClose} />
              </ClosingSection>
            </div>
          ),
        },
        { key: "overhead", label: K.docTabs.overhead, icon: Calculator, badge: <TabCount n={doc.actualOverheadLines.length} />, content: <OverheadLinesTable lines={doc.actualOverheadLines} total={doc.actualOverhead} /> },
        {
          key: "variances",
          label: K.docTabs.variances,
          icon: Scale,
          badge: <TabCount n={doc.variances.filter((v) => Math.abs(v.amount) > 0.004).length} />,
          content: (
            <div>
              <p className="flex flex-wrap items-center gap-3 border-b px-3 py-2 text-xs text-muted-foreground">
                <span>{F.difference}: <VarianceAmount value={doc.wipBeforeClose} strong /></span>
                <span>{K.variance.favorable} &lt; 0 · {K.variance.unfavorable} &gt; 0</span>
              </p>
              <VarianceTable variances={doc.variances} total={doc.wipBeforeClose} />
            </div>
          ),
        },
        { key: "settlement", label: K.docTabs.settlement, icon: Wallet, content: <div className="p-4"><SettlementView settlement={doc.settlement} receiptWarehouseAccount={account} /></div> },
        {
          key: "accounting",
          label: K.docTabs.accounting,
          icon: BookOpen,
          content: <div className="p-4"><JournalEntryView entry={toJournalEntry(doc.journal, { id: doc.id, type: "closing", number: doc.number, isCorrection: doc.isCorrection }, lk.accounts, lk.costCenters)} /></div>,
        },
        { key: "audit", label: K.docTabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      {open && <ReopenOrderDialog closing={doc} onClose={() => setOpen(false)} />}
    </DocumentLayout>
  );
}
