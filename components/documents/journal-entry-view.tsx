import { CheckCircle2, AlertTriangle, BookOpen } from "lucide-react";
import { EmptyState } from "@/components/common/states";
import { formatAmount, formatDate } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import type { JournalEntry, JournalLine } from "@/lib/types/common";
import { cn } from "@/lib/utils";

/** Journal entry table: account, debit, credit, cost center; totals + balance check. */
export function JournalEntryView({
  entry,
  lines: linesProp,
  title = labels.journal.title,
  note,
  className,
}: {
  entry?: JournalEntry | null;
  /** Preview lines (before posting) */
  lines?: JournalLine[];
  title?: string;
  note?: string;
  className?: string;
}) {
  const lines = entry?.lines ?? linesProp ?? [];
  if (!lines.length) return <EmptyState icon={BookOpen} title={labels.journal.noEntry} body={note} />;
  const dr = lines.reduce((s, l) => s + l.debit, 0);
  const cr = lines.reduce((s, l) => s + l.credit, 0);
  const balanced = Math.abs(dr - cr) < 0.005;

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <BookOpen className="size-4 text-muted-foreground" />
          {title}
          {entry && (
            <span className="font-mono text-xs font-normal text-muted-foreground" dir="ltr">
              {entry.number}
            </span>
          )}
          {entry?.isCorrection && <span className="rounded bg-warning-soft px-1.5 text-[11px] text-warning">تصحيح</span>}
        </div>
        {entry && (
          <div className="flex gap-3 text-xs text-muted-foreground">
            <span>
              {labels.common.date}: <span className="tabular-nums">{formatDate(entry.date)}</span>
            </span>
            <span>
              {labels.journal.reference}:{" "}
              <span className="font-mono" dir="ltr">
                {entry.reference}
              </span>
            </span>
          </div>
        )}
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="px-3 py-2 text-start font-medium">{labels.journal.account}</th>
              <th className="px-3 py-2 text-end font-medium">{labels.journal.debit}</th>
              <th className="px-3 py-2 text-end font-medium">{labels.journal.credit}</th>
              <th className="px-3 py-2 text-start font-medium">{labels.journal.costCenter}</th>
              <th className="px-3 py-2 text-start font-medium">{labels.common.description}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className={cn("px-3 py-1.5", l.credit > 0 && l.debit === 0 && "ps-8")}>
                  <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                    {l.account}
                  </span>{" "}
                  {l.accountName}
                </td>
                <td className="px-3 py-1.5 text-end tabular-nums">{l.debit ? formatAmount(l.debit) : ""}</td>
                <td className="px-3 py-1.5 text-end tabular-nums">{l.credit ? formatAmount(l.credit) : ""}</td>
                <td className="px-3 py-1.5 text-xs text-muted-foreground">{l.costCenterName ?? "—"}</td>
                <td className="px-3 py-1.5 text-xs text-muted-foreground">{l.memo ?? ""}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-table-head font-semibold">
            <tr>
              <td className="px-3 py-2">{labels.journal.totals}</td>
              <td className="px-3 py-2 text-end tabular-nums">{formatAmount(dr)}</td>
              <td className="px-3 py-2 text-end tabular-nums">{formatAmount(cr)}</td>
              <td colSpan={2} className="px-3 py-2">
                <span className={cn("inline-flex items-center gap-1 text-xs font-medium", balanced ? "text-success" : "text-danger")}>
                  {balanced ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
                  {balanced ? labels.journal.balanced : `${formatAmount(dr - cr)}`}
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
