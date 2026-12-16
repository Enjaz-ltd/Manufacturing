"use client";

import { useParams, useRouter } from "next/navigation";
import { BookOpen, ClipboardList, FileText, History, PackageMinus, Undo2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ReadField } from "@/components/common/form-field";
import { ConfirmDialog } from "@/components/common/modal";
import { TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { LinesGrid } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { announce } from "@/components/inventory/announce";
import { CorrectionBadge, IssueLink } from "@/components/inventory/stock-badges";
import { ConfirmationLink, ConfirmationTypeBadge } from "@/components/manufacturing/confirmation-badges";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { QualityFields } from "@/components/manufacturing/quality-fields";
import { auditFor } from "@/lib/audit";
import { confirmationCorrectionBlocker } from "@/lib/engine/confirmation";
import { StockError } from "@/lib/engine/stock-docs";
import { formatAmount, formatDate, formatDateTime, formatHours, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { toJournalEntry, useConfWorld } from "@/lib/store/stock";

const C = labels.confirmations;
const F = C.fields;

export default function ConfirmationDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const status = useData((s) => s.status);
  const audit = useData((s) => s.audit);
  const centers = useData((s) => s.workCenters);
  const correct = useData((s) => s.correctConfirmation);
  const world = useConfWorld();
  const lk = useLookups();
  const [open, setOpen] = useState(false);
  const entries = useMemo(() => auditFor(audit, "confirmation", id), [audit, id]);
  const doc = world.confirmations.find((c) => c.id === id);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!doc) return <RecordNotFound backHref="/manufacturing/confirmations" backLabel={labels.common.backToList} />;

  const order = world.orders.find((o) => o.id === doc.productionOrderId);
  const wo = order?.workOrders.find((w) => w.seq === doc.workOrderSeq);
  const wc = centers.find((c) => c.id === doc.workCenterId);
  const bf = doc.backflushIssueId ? world.issues.find((g) => g.id === doc.backflushIssueId) : undefined;
  const corrects = doc.correctsId ? world.confirmations.find((c) => c.id === doc.correctsId) : undefined;
  const correctedBy = doc.correctedById ? world.confirmations.find((c) => c.id === doc.correctedById) : undefined;
  const form = doc.qualityFormId ? lk.qualityForms.get(doc.qualityFormId) : undefined;
  const sign = doc.isCorrection ? -1 : 1;
  const blocker = confirmationCorrectionBlocker(world, doc.id);

  const run = () => {
    try {
      const res = correct(doc.id);
      announce(res, "correct");
      router.push(`/manufacturing/confirmations/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(labels.inventory.cannotCorrect, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  return (
    <DocumentLayout
      title={C.docTitle}
      crumbs={[{ label: doc.number }]}
      status={
        <span className="inline-flex items-center gap-2">
          <ConfirmationTypeBadge status={doc.type} />
          <CorrectionBadge doc={doc} />
        </span>
      }
      subtitle={<span className="font-mono" dir="ltr">{doc.number}</span>}
      summary={[
        { label: F.labor, value: formatAmount(sign * doc.laborAmount) },
        { label: F.machine, value: formatAmount(sign * doc.machineAmount) },
        { label: F.total, value: formatAmount(sign * doc.amount), unit: labels.app.currency },
      ]}
      closeHref="/manufacturing/confirmations"
      actions={[{ key: "correct", label: C.correct, icon: Undo2, perm: "Manufacturing.Confirmations.Correct", destructive: true, onClick: () => setOpen(true), disabledReason: blocker }]}
      header={
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReadField label={F.number}><span className="font-mono" dir="ltr">{doc.number}</span></ReadField>
          <ReadField label={F.date}>{formatDate(doc.date)}</ReadField>
          <ReadField label={F.order}>{order ? <OrderLink id={order.id} number={order.number} /> : "—"}</ReadField>
          <ReadField label={F.workOrder}>{wo ? `${wo.seq} — ${wo.name}` : doc.workOrderSeq}</ReadField>
          <ReadField label={F.center}>{wc?.name ?? doc.workCenterId}</ReadField>
          <ReadField label={F.good}><span className="tabular-nums">{formatQty(sign * doc.goodQty)}</span></ReadField>
          <ReadField label={F.scrap}><span className="tabular-nums">{formatQty(sign * doc.scrapQty)}</span>{doc.scrapReason && <span className="ms-2 text-xs text-muted-foreground">{doc.scrapReason}</span>}</ReadField>
          <ReadField label={`${F.setupH} / ${F.machineH} / ${F.cleanupH}`}><span className="tabular-nums">{[doc.setupH, doc.machineH, doc.cleanupH].map((h) => formatQty(sign * h, 2)).join(" / ")}</span></ReadField>
          <ReadField label={F.laborH}><span className="tabular-nums">{formatHours(sign * doc.laborH)}</span></ReadField>
          <ReadField label={F.backflushIssue}>{bf ? <IssueLink id={bf.id} number={bf.number} /> : "—"}</ReadField>
          {corrects && <ReadField label={C.correctionOf}><ConfirmationLink id={corrects.id} number={corrects.number} /></ReadField>}
          {correctedBy && <ReadField label={C.correctedBy}><ConfirmationLink id={correctedBy.id} number={correctedBy.number} /></ReadField>}
          <ReadField label={labels.inventory.fields.postedBy}>{doc.postedBy}</ReadField>
          <ReadField label={labels.inventory.fields.postedAt}>{formatDateTime(doc.postedAt)}</ReadField>
        </div>
      }
      tabs={[
        {
          key: "employees",
          label: C.docTabs.employees,
          icon: Users,
          badge: <TabCount n={doc.employees.length} />,
          content: (
            <LinesGrid
              rows={doc.employees}
              getRowId={(e) => e.employeeId}
              readOnly
              empty={<p className="p-6 text-center text-sm text-muted-foreground">{C.noEmployees}</p>}
              columns={[
                { id: "employee", header: F.employee, cell: (e) => <span className="font-medium">{lk.employees.get(e.employeeId)?.name ?? e.employeeId}</span> },
                { id: "job", header: F.jobTitle, cell: (e) => <span className="text-xs text-muted-foreground">{lk.employees.get(e.employeeId)?.jobTitle}</span> },
                { id: "hours", header: F.hours, align: "end", sum: (e) => sign * e.hours, sumFormat: (n) => formatHours(n), cell: (e) => <span className="tabular-nums">{formatHours(sign * e.hours)}</span> },
                { id: "amount", header: F.amount, align: "end", sum: (e) => sign * e.hours * doc.laborRate, sumFormat: (n) => formatAmount(n), cell: (e) => <span className="tabular-nums">{formatAmount(sign * e.hours * doc.laborRate)}</span> },
              ]}
            />
          ),
        },
        {
          key: "quality",
          label: C.docTabs.quality,
          icon: ClipboardList,
          content: <div className="p-4">{form ? <QualityFields form={form} value={doc.qualityResult} /> : <EmptyState icon={ClipboardList} title={C.noQualityForm} body={null} />}</div>,
        },
        {
          key: "backflush",
          label: C.docTabs.backflush,
          icon: PackageMinus,
          badge: <TabCount n={bf?.lines.length ?? 0} />,
          content: bf ? (
            <div>
              <p className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
                <IssueLink id={bf.id} number={bf.number} /> · {C.backflushNote}
              </p>
              <LinesGrid
                rows={bf.lines}
                getRowId={(l) => l.id}
                readOnly
                columns={[
                  { id: "item", header: labels.inventory.fields.item, cell: (l) => <span className="font-medium">{lk.items.get(l.itemId)?.name}</span> },
                  { id: "qty", header: labels.inventory.fields.qty, align: "end", cell: (l) => <span className="tabular-nums">{formatQty((bf.isCorrection ? -1 : 1) * l.qty)} {lk.uoms.get(l.uomId)?.name}</span> },
                  { id: "warehouse", header: labels.inventory.fields.warehouse, cell: (l) => lk.warehouses.get(l.warehouseId)?.name ?? l.warehouseId },
                  { id: "batches", header: labels.inventory.fields.batches, cell: (l) => <span className="font-mono text-xs" dir="ltr">{l.batches.map((u) => `${world.batches.find((b) => b.id === u.batchId)?.code ?? u.batchId} × ${formatQty(u.qty)}`).join("، ") || "—"}</span> },
                  { id: "unitCost", header: labels.inventory.fields.unitCost, align: "end", cell: (l) => <span className="tabular-nums">{formatUnitCost(l.unitCost)}</span> },
                  { id: "amount", header: labels.inventory.fields.amount, align: "end", sum: (l) => (bf.isCorrection ? -1 : 1) * l.amount, cell: (l) => <span className="tabular-nums">{formatAmount((bf.isCorrection ? -1 : 1) * l.amount)}</span> },
                ]}
              />
            </div>
          ) : (
            <EmptyState icon={PackageMinus} title={C.noBackflush} body={null} />
          ),
        },
        {
          key: "accounting",
          label: C.docTabs.accounting,
          icon: BookOpen,
          content: (
            <div className="space-y-3 p-4">
              <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{C.ratesFixed(formatUnitCost(doc.laborRate), formatUnitCost(doc.machineRate))}</p>
              <div className="grid gap-1 text-xs tabular-nums text-muted-foreground sm:grid-cols-2">
                <span>{F.labor}: {C.costFormula.labor(formatQty(doc.laborH, 2), formatQty(doc.setupH + doc.cleanupH, 2), doc.defaultWorkers, formatUnitCost(doc.laborRate))} = <b className="text-foreground">{formatAmount(doc.laborAmount)}</b></span>
                <span>{F.machine}: {C.costFormula.machine(formatQty(doc.machineH, 2), formatQty(doc.setupH + doc.cleanupH, 2), formatUnitCost(doc.machineRate))} = <b className="text-foreground">{formatAmount(doc.machineAmount)}</b></span>
              </div>
              <JournalEntryView entry={toJournalEntry(doc.journal, { id: doc.id, type: "confirmation", number: doc.number, isCorrection: doc.isCorrection }, lk.accounts, lk.costCenters)} />
            </div>
          ),
        },
        { key: "notes", label: C.docTabs.notes, icon: FileText, content: <div className="p-4">{doc.notes ? <NotesEditor value={doc.notes} readOnly label={C.docTabs.notes} /> : <EmptyState icon={FileText} title={labels.common.none} body={null} />}</div> },
        { key: "audit", label: labels.inventory.tabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={C.correctTitle}
        description={C.correctBody(doc.number)}
        confirmLabel={C.correct}
        destructive
        onConfirm={() => {
          setOpen(false);
          run();
        }}
      />
    </DocumentLayout>
  );
}
