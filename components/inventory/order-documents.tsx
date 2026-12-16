"use client";

import { FileStack } from "lucide-react";
import { useMemo } from "react";
import { SimpleTable } from "@/components/common/simple-table";
import { EmptyState } from "@/components/common/states";
import { orderDocuments } from "@/lib/engine/stock-docs";
import { formatAmount, formatDate } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { signedAmount } from "@/lib/store/stock";
import { CorrectionBadge, IssueLink, IssueSourceBadge, ReceiptKindBadge, ReceiptLink } from "./stock-badges";
import { ConfirmationLink, ConfirmationTypeBadge } from "@/components/manufacturing/confirmation-badges";
import { ClosingLink } from "@/components/manufacturing/closing-parts";

const L = labels.inventory;
const F = L.fields;

/** The order's "المستندات" tab: issues, receipts, confirmations and closing documents, oldest first. */
export function OrderDocumentsTab({ orderId }: { orderId: string }) {
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  const confirmations = useData((s) => s.confirmations);
  const closings = useData((s) => s.closings);
  const docs = useMemo(() => {
    const d = orderDocuments({ issues, receipts }, orderId);
    return [
      ...d.issues.map((doc) => ({ type: "issue" as const, doc })),
      ...d.receipts.map((doc) => ({ type: "receipt" as const, doc })),
      ...confirmations.filter((c) => c.productionOrderId === orderId).map((doc) => ({ type: "confirmation" as const, doc })),
      ...closings.filter((c) => c.productionOrderId === orderId).map((doc) => ({ type: "closing" as const, doc })),
    ].sort((a, b) => a.doc.postedAt.localeCompare(b.doc.postedAt));
  }, [issues, receipts, confirmations, closings, orderId]);

  if (!docs.length) return <EmptyState icon={FileStack} title={labels.productionOrders.docs.empty} body={null} />;
  return (
    <SimpleTable
      head={[F.number, F.date, F.kind, F.triggeredBy, F.lines, F.amount, F.correction]}
      align={["start", "start", "start", "start", "end", "end", "start"]}
      rows={docs.map((r) => {
        const { doc } = r;
        const link =
          r.type === "issue" ? <IssueLink id={doc.id} number={doc.number} /> : r.type === "receipt" ? <ReceiptLink id={doc.id} number={doc.number} /> : r.type === "confirmation" ? <ConfirmationLink id={doc.id} number={doc.number} /> : <ClosingLink id={doc.id} number={doc.number} />;
        const kind =
          r.type === "issue" ? (
            <span className="inline-flex items-center gap-1.5">{L.goodsIssue} <IssueSourceBadge status={r.doc.source} /></span>
          ) : r.type === "receipt" ? (
            <ReceiptKindBadge status={r.doc.kind} />
          ) : r.type === "confirmation" ? (
            <span className="inline-flex items-center gap-1.5">{labels.confirmations.docTitle} <ConfirmationTypeBadge status={r.doc.type} /></span>
          ) : (
            labels.closings.docTitle
          );
        const amount = r.type === "closing" ? (r.doc.isCorrection ? -1 : 1) * r.doc.wipBeforeClose : signedAmount(r.doc);
        return [
          <span key="n">{link}</span>,
          <span key="d" className="tabular-nums">{formatDate(doc.date)}</span>,
          <span key="k">{kind}</span>,
          <span key="t" className="font-mono text-xs" dir="ltr">{r.type === "issue" ? (r.doc.triggeredBy ?? "—") : "—"}</span>,
          <span key="l" className="tabular-nums">{r.type === "issue" || r.type === "receipt" ? r.doc.lines.length : "—"}</span>,
          <span key="a" className="tabular-nums">{formatAmount(amount)}</span>,
          <CorrectionBadge key="c" doc={doc} />,
        ];
      })}
    />
  );
}
