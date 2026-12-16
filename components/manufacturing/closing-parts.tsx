"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { makeStatusBadge } from "@/components/common/status-badge";
import { SimpleTable } from "@/components/common/simple-table";
import { IssueLink, ReceiptLink } from "@/components/inventory/stock-badges";
import { ConfirmationLink } from "@/components/manufacturing/confirmation-badges";
import { formatAmount, formatDate, formatHours, formatPct, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useLookups } from "@/lib/store/lookups";
import { useData } from "@/lib/store/data";
import type { ClosingCostRow, ClosingOverheadLine, ClosingSettlement, ClosingVariance, ProductionOrderClosing, VarianceDetail, WipMovement } from "@/lib/types/manufacturing";
import { cn } from "@/lib/utils";

const K = labels.closings;

export type ClosingState = "posted" | "corrected" | "correction";
export const closingState = (c: Pick<ProductionOrderClosing, "isCorrection" | "correctedById">): ClosingState => (c.isCorrection ? "correction" : c.correctedById ? "corrected" : "posted");

export const ClosingStatusBadge = makeStatusBadge<ClosingState>({
  posted: { label: K.statuses.posted, tone: "success" },
  corrected: { label: K.statuses.corrected, tone: "neutral" },
  correction: { label: K.statuses.correction, tone: "warning" },
});

export function ClosingLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/manufacturing/closings/${id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {number}
    </Link>
  );
}

/** A variance amount: favourable (negative) in green, unfavourable in red. */
export function VarianceAmount({ value, strong }: { value: number; strong?: boolean }) {
  return <span className={cn("tabular-nums", strong && "font-semibold", value < -0.004 ? "text-success" : value > 0.004 ? "text-danger" : "text-muted-foreground")}>{formatAmount(value)}</span>;
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {aside && <span className="text-xs text-muted-foreground">{aside}</span>}
      </div>
      <div className="overflow-hidden rounded-lg border">{children}</div>
    </section>
  );
}

/** CL-4: actual overhead lines at the rates on the rules at closing. */
export function OverheadLinesTable({ lines, total }: { lines: ClosingOverheadLine[]; total: number }) {
  const lk = useLookups();
  const O = K.overhead;
  if (!lines.length) return <p className="p-4 text-center text-sm text-muted-foreground">{O.none}</p>;
  return (
    <SimpleTable
      head={[O.rule, O.basis, O.rate, O.base, O.amount, O.account, O.costCenter]}
      align={["start", "start", "end", "end", "end", "start", "start"]}
      rows={lines.map((l) => [
        <span key="r">
          <span className="font-mono text-xs text-muted-foreground" dir="ltr">{l.code}</span> {l.name}
        </span>,
        labels.overheadRates.bases[l.basis],
        <span key="t" className="tabular-nums">{l.basis.endsWith("_cost") ? formatPct(l.rate) : formatUnitCost(l.rate)}</span>,
        <span key="b" className="tabular-nums">{l.basis.endsWith("_cost") ? formatAmount(l.baseAmount) : formatQty(l.baseAmount, 2)}</span>,
        <span key="a" className="tabular-nums font-medium">{formatAmount(l.amount)}</span>,
        <span key="c" className="font-mono text-xs" dir="ltr">{l.absorptionAccount}</span>,
        <span key="cc" className="text-xs">{l.costCenterId ? (lk.costCenters.get(l.costCenterId)?.name ?? l.costCenterId) : "—"}</span>,
      ])}
      foot={[O.total, "", "", "", <span key="t" className="tabular-nums font-semibold">{formatAmount(total)}</span>, "", ""]}
    />
  );
}

/** CL-5: the order's WIP, document by document, then the actual overhead. */
export function WipMovementTable({ movements, overhead, total }: { movements: WipMovement[]; overhead?: number; total?: number }) {
  const W = K.wip;
  const rows = [...movements, ...(overhead ? [{ docType: "overhead" as const, docId: null, number: "", date: "", amount: overhead }] : [])];
  let balance = 0;
  const link = (m: WipMovement) =>
    m.docType === "goodsIssue" ? <IssueLink id={m.docId!} number={m.number} /> : m.docType === "goodsReceipt" ? <ReceiptLink id={m.docId!} number={m.number} /> : m.docType === "confirmation" ? <ConfirmationLink id={m.docId!} number={m.number} /> : <span className="text-xs text-muted-foreground">—</span>;
  return (
    <SimpleTable
      head={["#", W.doc, labels.closings.fields.date, W.amount, W.balance]}
      align={["start", "start", "start", "end", "end"]}
      rows={rows.map((m, i) => {
        balance = Math.round((balance + m.amount) * 100) / 100;
        return [
          <span key="i" className="tabular-nums text-muted-foreground">{i + 1}</span>,
          <span key="d" className="inline-flex items-center gap-2 whitespace-nowrap">
            <span className="text-xs text-muted-foreground">{W.kinds[m.docType]}</span> {link(m)}
          </span>,
          <span key="t" className="whitespace-nowrap tabular-nums">{m.date ? formatDate(m.date) : "—"}</span>,
          <span key="a" className={cn("tabular-nums", m.amount < 0 && "text-muted-foreground")}>{formatAmount(m.amount)}</span>,
          <span key="b" className="tabular-nums font-medium">{formatAmount(balance)}</span>,
        ];
      })}
      foot={total !== undefined ? [K.fields.wipBeforeClose, "", "", "", <span key="t" className="tabular-nums font-semibold">{formatAmount(total)}</span>] : undefined}
    />
  );
}

/** §8.4: planned / target / actual / variance per cost element. */
export function CostComparisonTable({ rows }: { rows: ClosingCostRow[] }) {
  const C = K.cost;
  const body = rows.filter((r) => r.key !== "total" && (r.key !== "byProducts" || r.planned || r.actual));
  const total = rows.find((r) => r.key === "total");
  return (
    <SimpleTable
      head={[C.element, C.planned, C.target, C.actual, C.variance]}
      align={["start", "end", "end", "end", "end"]}
      rows={body.map((r) => [
        C.rows[r.key],
        <span key="p" className="tabular-nums">{formatAmount(r.planned)}</span>,
        <span key="t" className="tabular-nums">{formatAmount(r.target)}</span>,
        <span key="a" className="tabular-nums">{formatAmount(r.actual)}</span>,
        <VarianceAmount key="v" value={r.variance} />,
      ])}
      foot={
        total
          ? [
              C.rows.total,
              <span key="p" className="tabular-nums">{formatAmount(total.planned)}</span>,
              <span key="t" className="tabular-nums">{formatAmount(total.target)}</span>,
              <span key="a" className="tabular-nums">{formatAmount(total.actual)}</span>,
              <VarianceAmount key="v" value={total.variance} strong />,
            ]
          : undefined
      }
    />
  );
}

/** CL-6: the nine categories with their formula; details (items, centers, cost centers) per row. */
export function VarianceTable({ variances, total }: { variances: ClosingVariance[]; total: number }) {
  const lk = useLookups();
  const centers = useData((s) => s.workCenters);
  const V = K.variance;
  const who = (d: VarianceDetail) =>
    d.itemId ? lk.items.get(d.itemId)?.name ?? d.itemId : d.workCenterId ? `${centers.find((c) => c.id === d.workCenterId)?.name ?? d.workCenterId}${d.resource ? ` — ${V[d.resource]}` : ""}` : V.orderLevel;
  const num = (v: number | null, d: VarianceDetail) => (v === null ? "—" : d.resource ? formatHours(v) : formatQty(v));
  return (
    <SimpleTable
      head={[V.category, V.formula, V.amount]}
      align={["start", "start", "end"]}
      rows={variances.map((v) => [
        <span key="c" className="font-medium">{K.categories[v.category]}</span>,
        <span key="f" className="text-xs text-muted-foreground">{K.formulas[v.category]}</span>,
        <VarianceAmount key="a" value={v.amount} />,
      ])}
      expand={(i) => {
        const v = variances[i];
        if (!v.details.length) return null;
        return (
          <div className="rounded-md border bg-card">
            <SimpleTable
              head={[V.detail, V.actual, V.target, V.amount, V.costCenter]}
              align={["start", "end", "end", "end", "start"]}
              rows={v.details.map((d) => [
                who(d),
                <span key="a" className="tabular-nums">{num(d.actual, d)}</span>,
                <span key="t" className="tabular-nums">{num(d.target, d)}</span>,
                <VarianceAmount key="m" value={d.amount} />,
                <span key="cc" className="text-xs">{d.costCenterId ? (lk.costCenters.get(d.costCenterId)?.name ?? d.costCenterId) : "—"}</span>,
              ])}
            />
          </div>
        );
      }}
      foot={[V.sum, "", <VarianceAmount key="s" value={total} strong />]}
    />
  );
}

/** CL-7 … CL-10: scrap expensed, the rest by the product's cost method. */
export function SettlementView({ settlement: s, receiptWarehouseAccount }: { settlement: ClosingSettlement; receiptWarehouseAccount: string }) {
  const S = K.settlement;
  const lk = useLookups();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={S.scrapTitle} value={formatAmount(s.scrap)} />
        <Stat label={S.remainder} value={<VarianceAmount value={s.remainder} strong />} />
        <Stat label={labels.closings.fields.method} value={K.methods[s.method]} />
      </div>
      {Math.abs(s.remainder) < 0.005 ? (
        <p className="text-sm text-muted-foreground">{S.nothing}</p>
      ) : s.standardLines.length ? (
        <Section title={S.standardTitle}>
          <SimpleTable
            head={[V.category, S.account, V.costCenter, S.amount]}
            align={["start", "start", "start", "end"]}
            rows={s.standardLines.map((l) => [
              K.categories[l.category],
              <span key="a" className="font-mono text-xs" dir="ltr">{l.account} <span className="font-sans text-muted-foreground">{lk.accounts.get(l.account)?.name}</span></span>,
              <span key="c" className="text-xs">{l.costCenterId ? lk.costCenters.get(l.costCenterId)?.name : "—"}</span>,
              <VarianceAmount key="m" value={l.amount} />,
            ])}
          />
        </Section>
      ) : (
        <Section title={S.averageTitle} aside={S.categoriesNote}>
          <SimpleTable
            head={["", labels.closings.fields.received, S.sold, S.inStock, S.amount]}
            align={["start", "end", "end", "end", "end"]}
            rows={[
              [
                <span key="l">{S.inventoryShare} <span className="font-mono text-xs text-muted-foreground" dir="ltr">{receiptWarehouseAccount}</span></span>,
                <span key="r" className="tabular-nums">{formatQty(s.receivedQty)}</span>,
                "",
                <span key="s" className="tabular-nums">{formatQty(s.stockQty)}</span>,
                <VarianceAmount key="a" value={s.inventoryShare} />,
              ],
              [
                <span key="l">{S.cogsShare} <span className="font-mono text-xs text-muted-foreground" dir="ltr">5110</span></span>,
                "",
                <span key="s" className="tabular-nums">{formatQty(s.soldQty)}</span>,
                "",
                <VarianceAmount key="a" value={s.cogsShare} />,
              ],
            ]}
          />
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">{s.method === "fifo" ? S.fifoNote : S.averageNote} · {S.byProductNote}</p>
        </Section>
      )}
    </div>
  );
}

const V = K.variance;

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-base font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export { Section as ClosingSection };
