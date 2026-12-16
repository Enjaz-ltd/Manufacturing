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

const L = labels.inventory;
const F = L.fields;

/** The order's "المستندات" tab: its goods issues and receipts, oldest first (confirmations and closing come later). */
export function OrderDocumentsTab({ orderId }: { orderId: string }) {
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  const docs = useMemo(() => {
    const d = orderDocuments({ issues, receipts }, orderId);
    return [...d.issues.map((doc) => ({ type: "issue" as const, doc })), ...d.receipts.map((doc) => ({ type: "receipt" as const, doc }))].sort((a, b) => a.doc.postedAt.localeCompare(b.doc.postedAt));
  }, [issues, receipts, orderId]);

  if (!docs.length) return <EmptyState icon={FileStack} title={labels.productionOrders.docs.empty} body={null} />;
  return (
    <SimpleTable
      head={[F.number, F.date, F.kind, F.triggeredBy, F.lines, F.amount, F.correction]}
      align={["start", "start", "start", "start", "end", "end", "start"]}
      rows={docs.map(({ type, doc }) => [
        type === "issue" ? <IssueLink key="n" id={doc.id} number={doc.number} /> : <ReceiptLink key="n" id={doc.id} number={doc.number} />,
        <span key="d" className="tabular-nums">{formatDate(doc.date)}</span>,
        type === "issue" ? (
          <span key="k" className="inline-flex items-center gap-1.5">{L.goodsIssue} <IssueSourceBadge status={doc.source} /></span>
        ) : (
          <ReceiptKindBadge key="k" status={doc.kind} />
        ),
        <span key="t" className="font-mono text-xs" dir="ltr">{type === "issue" ? doc.triggeredBy ?? "—" : "—"}</span>,
        <span key="l" className="tabular-nums">{doc.lines.length}</span>,
        <span key="a" className="tabular-nums">{formatAmount(signedAmount(doc))}</span>,
        <CorrectionBadge key="c" doc={doc} />,
      ])}
    />
  );
}
