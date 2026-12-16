"use client";

import Link from "next/link";
import { ArrowLeftRight, PackageMinus, Undo2, Wallet } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { CorrectionBadge, IssueLink, IssueSourceBadge } from "@/components/inventory/stock-badges";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { formatAmount, formatDate, formatInt } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { signedAmount as signed } from "@/lib/store/stock";
import type { GoodsIssue } from "@/lib/types/inventory";

const L = labels.inventory;
const F = L.fields;
const MONTH = TODAY.slice(0, 7);


export default function GoodsIssuesList() {
  const status = useData((s) => s.status);
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  const confirmations = useData((s) => s.confirmations);
  const orders = useData((s) => s.productionOrders);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const orderNo = useMemo(() => new Map(orders.map((o) => [o.id, o.number])), [orders]);
  const byNumber = useMemo(() => new Map([...receipts, ...confirmations].map((d) => [d.number, d])), [receipts, confirmations]);
  const warehousesOf = (g: GoodsIssue) => [...new Set(g.lines.map((l) => l.warehouseId))];

  const columns = useMemo<Column<GoodsIssue>[]>(
    () => [
      { id: "number", header: F.number, fixed: true, value: (g) => g.number, cell: (g) => <IssueLink id={g.id} number={g.number} /> },
      { id: "date", header: F.date, value: (g) => g.date, cell: (g) => <span className="tabular-nums">{formatDate(g.date)}</span> },
      { id: "order", header: F.base, groupable: true, value: (g) => orderNo.get(g.productionOrderId) ?? "", cell: (g) => <OrderLink id={g.productionOrderId} number={orderNo.get(g.productionOrderId) ?? ""} /> },
      { id: "source", header: F.source, groupable: true, value: (g) => L.sources[g.source], cell: (g) => <IssueSourceBadge status={g.source} /> },
      {
        id: "trigger",
        header: F.triggeredBy,
        value: (g) => g.triggeredBy,
        cell: (g) => {
          if (!g.triggeredBy) return <span className="text-muted-foreground">{g.source === "backflush" ? L.triggeredByConfirmation : L.noTrigger}</span>;
          const d = byNumber.get(g.triggeredBy);
          return d ? (
            <Link href={"kind" in d ? `/inventory/goods-receipts/${d.id}` : `/manufacturing/confirmations/${d.id}`} className="font-mono text-xs text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
              {g.triggeredBy}
            </Link>
          ) : (
            <span className="font-mono text-xs" dir="ltr">{g.triggeredBy}</span>
          );
        },
      },
      { id: "warehouse", header: F.warehouse, groupable: true, value: (g) => warehousesOf(g).map((w) => lk.warehouses.get(w)?.code ?? w).join("، "), cell: (g) => <span className="whitespace-nowrap">{warehousesOf(g).map((w) => lk.warehouses.get(w)?.code ?? w).join("، ")}</span> },
      { id: "lines", header: F.lines, align: "end", value: (g) => g.lines.length, cell: (g) => <span className="tabular-nums">{g.lines.length}</span> },
      { id: "amount", header: F.amount, align: "end", value: (g) => signed(g), sum: (g) => signed(g), sumFormat: (n) => formatAmount(n), cell: (g) => <span className="tabular-nums">{formatAmount(signed(g))}</span> },
      { id: "correction", header: F.correction, value: (g) => (g.isCorrection ? L.correctionBadge : g.correctedById ? L.correctedBadge : ""), cell: (g) => <CorrectionBadge doc={g} /> },
      { id: "postedBy", header: F.postedBy, hidden: true, value: (g) => g.postedBy },
    ],
     
    [lk, orderNo, byNumber],
  );

  const tabs: StatusTab<GoodsIssue>[] = [
    { key: "all", label: L.tabs.all },
    { key: "manual", label: L.tabs.manual, filter: (g) => g.source === "manual" && !g.isCorrection },
    { key: "backflush", label: L.tabs.backflush, filter: (g) => g.source === "backflush" && !g.isCorrection },
    { key: "corrections", label: L.tabs.corrections, filter: (g) => g.isCorrection },
  ];

  const filters: ListFilter<GoodsIssue>[] = [
    { id: "order", label: L.filters.order, options: (rows) => [...new Set(rows.map((g) => g.productionOrderId))].map((v) => ({ value: v, label: orderNo.get(v) ?? v })), match: (g, v) => v.includes(g.productionOrderId) },
    { id: "warehouse", label: L.filters.warehouse, options: (rows) => [...new Set(rows.flatMap(warehousesOf))].map((v) => ({ value: v, label: lk.warehouses.get(v)?.name ?? v })), match: (g, v) => warehousesOf(g).some((w) => v.includes(w)) },
    { id: "item", label: L.filters.item, options: (rows) => [...new Set(rows.flatMap((g) => g.lines.map((l) => l.itemId)))].map((v) => ({ value: v, label: lk.items.get(v)?.name ?? v })), match: (g, v) => g.lines.some((l) => v.includes(l.itemId)) },
    { id: "date", label: L.filters.dateRange, options: [{ value: "thisMonth", label: labels.productionOrders.dateRanges.thisMonth }, { value: "earlier", label: labels.productionOrders.dateRanges.earlier }], match: (g, v) => v.includes(g.date.startsWith(MONTH) ? "thisMonth" : "earlier") },
  ];

  const ready = status === "ready";
  const month = issues.filter((g) => g.date.startsWith(MONTH));
  const live = issues.filter((g) => !g.isCorrection);
  const backflush = live.filter((g) => g.source === "backflush").length;

  return (
    <ListPage
      rows={ready ? issues : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(g) => g.id}
      rowHref={(g) => `/inventory/goods-issues/${g.id}`}
      tabs={tabs}
      filters={filters}
      search={(g) => `${g.number} ${orderNo.get(g.productionOrderId) ?? ""} ${g.triggeredBy ?? ""} ${g.lines.map((l) => lk.items.get(l.itemId)?.name ?? "").join(" ")}`}
      searchPlaceholder={L.searchIssues}
      addHref="/inventory/goods-issues/new"
      addLabel={L.newIssue}
      addPerm="Inventory.GoodsIssue.Create"
      defaultSort={{ id: "number", dir: "desc" }}
      rowClassName={(g) => (g.correctedById ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={L.kpi.issuedMonth} value={ready ? formatAmount(month.reduce((s, g) => s + signed(g), 0)) : "—"} icon={Wallet} tone="violet" />
          <KPICard label={L.kpi.backflushVsManual} value={ready ? `${formatInt(backflush)} / ${formatInt(live.length - backflush)}` : "—"} icon={ArrowLeftRight} tone="info" />
          <KPICard label={labels.inventory.goodsIssues} value={ready ? formatInt(month.filter((g) => !g.isCorrection).length) : "—"} hint={labels.productionOrders.dateRanges.thisMonth} icon={PackageMinus} tone="success" />
          <KPICard label={L.kpi.corrections} value={ready ? formatInt(month.filter((g) => g.isCorrection).length) : "—"} icon={Undo2} tone="warning" />
        </KPIGrid>
      }
    />
  );
}
