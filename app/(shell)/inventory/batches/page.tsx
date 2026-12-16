"use client";

import { AlertTriangle, CalendarClock, Layers, Lock } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { BatchStateBadge, batchState, IssueLink, ReceiptLink } from "@/components/inventory/stock-badges";
import { TODAY } from "@/lib/clock";
import { batchAvailable, pinnedCommitted } from "@/lib/engine/batches";
import { formatDate, formatInt, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { Batch } from "@/lib/types/inventory";

const L = labels.inventory;
const F = L.fields;

/** Days from today to a date (negative = past). */
const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(TODAY)) / 86_400_000);

export default function BatchesPage() {
  const status = useData((s) => s.status);
  const batches = useData((s) => s.batches);
  const orders = useData((s) => s.productionOrders);
  const receipts = useData((s) => s.goodsReceipts);
  const issues = useData((s) => s.goodsIssues);
  const load = useData((s) => s.load);
  const lk = useLookups();

  const sourceOf = useMemo(() => {
    const m = new Map<string, { type: "receipt" | "issue"; id: string; number: string }>();
    for (const r of receipts) m.set(r.id, { type: "receipt", id: r.id, number: r.number });
    for (const g of issues) m.set(g.id, { type: "issue", id: g.id, number: g.number });
    return m;
  }, [receipts, issues]);

  const columns = useMemo<Column<Batch>[]>(
    () => [
      { id: "code", header: F.batchCode, fixed: true, value: (b) => b.code, cell: (b) => <span className="font-mono text-xs font-semibold" dir="ltr">{b.code}</span> },
      { id: "item", header: F.item, groupable: true, value: (b) => lk.items.get(b.itemId)?.name ?? b.itemId },
      { id: "warehouse", header: F.warehouse, groupable: true, value: (b) => lk.warehouses.get(b.warehouseId)?.name ?? b.warehouseId },
      { id: "qty", header: F.onHand, align: "end", value: (b) => b.qty, cell: (b) => <span className="tabular-nums">{formatQty(b.qty)} <span className="text-xs text-muted-foreground">{lk.uoms.get(lk.items.get(b.itemId)?.baseUomId ?? "")?.name}</span></span> },
      { id: "pinned", header: F.reserved, align: "end", value: (b) => pinnedCommitted(orders, b.id), cell: (b) => <span className="tabular-nums">{pinnedCommitted(orders, b.id) ? formatQty(pinnedCommitted(orders, b.id)) : "—"}</span> },
      { id: "available", header: F.available, align: "end", value: (b) => batchAvailable(b, orders, TODAY), cell: (b) => <span className="tabular-nums font-medium">{formatQty(batchAvailable(b, orders, TODAY))}</span> },
      { id: "production", header: F.productionDate, value: (b) => b.productionDate, cell: (b) => <span className="tabular-nums">{formatDate(b.productionDate)}</span> },
      {
        id: "expiry",
        header: F.expiryDate,
        value: (b) => b.expiryDate,
        cell: (b) => (b.expiryDate ? <span className={`tabular-nums ${daysTo(b.expiryDate) < 0 ? "text-danger" : daysTo(b.expiryDate) <= 30 ? "text-warning" : ""}`}>{formatDate(b.expiryDate)}</span> : <span className="text-muted-foreground">—</span>),
      },
      { id: "status", header: F.status, groupable: true, value: (b) => L.batchStatuses[batchState(b, TODAY)], cell: (b) => <BatchStateBadge status={batchState(b, TODAY)} /> },
      {
        id: "source",
        header: F.base,
        value: (b) => (b.sourceDocId ? sourceOf.get(b.sourceDocId)?.number ?? null : null),
        cell: (b) => {
          const s = b.sourceDocId ? sourceOf.get(b.sourceDocId) : undefined;
          if (!s) return <span className="text-xs text-muted-foreground">{L.noTrigger}</span>;
          return s.type === "receipt" ? <ReceiptLink id={s.id} number={s.number} /> : <IssueLink id={s.id} number={s.number} />;
        },
      },
    ],
    [lk, orders, sourceOf],
  );

  const tabs: StatusTab<Batch>[] = [
    { key: "available", label: L.batchStatuses.available, filter: (b) => batchState(b, TODAY) === "available" },
    { key: "expired", label: L.batchStatuses.expired, filter: (b) => batchState(b, TODAY) === "expired" },
    { key: "locked", label: L.batchStatuses.locked, filter: (b) => batchState(b, TODAY) === "locked" },
    { key: "empty", label: L.batchStatuses.empty, filter: (b) => batchState(b, TODAY) === "empty" },
    { key: "all", label: L.tabs.all },
  ];

  const filters: ListFilter<Batch>[] = [
    { id: "item", label: L.filters.item, options: (rs) => [...new Set(rs.map((b) => b.itemId))].map((v) => ({ value: v, label: lk.items.get(v)?.name ?? v })), match: (b, v) => v.includes(b.itemId) },
    { id: "warehouse", label: L.filters.warehouse, options: (rs) => [...new Set(rs.map((b) => b.warehouseId))].map((v) => ({ value: v, label: lk.warehouses.get(v)?.name ?? v })), match: (b, v) => v.includes(b.warehouseId) },
  ];

  const ready = status === "ready";
  const live = batches.filter((b) => b.qty > 0);
  const count = (s: string) => batches.filter((b) => batchState(b, TODAY) === s).length;
  const soon = live.filter((b) => b.expiryDate && daysTo(b.expiryDate) >= 0 && daysTo(b.expiryDate) <= 30).length;

  return (
    <ListPage
      rows={ready ? batches : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(b) => b.id}
      tabs={tabs}
      filters={filters}
      search={(b) => `${b.code} ${lk.items.get(b.itemId)?.name ?? ""}`}
      searchPlaceholder={L.searchBatches}
      defaultSort={{ id: "expiry", dir: "asc" }}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={L.batchStatuses.available} value={ready ? formatInt(count("available")) : "—"} icon={Layers} tone="success" />
          <KPICard label={L.kpi.expiringSoon} value={ready ? formatInt(soon) : "—"} icon={CalendarClock} tone="warning" />
          <KPICard label={L.batchStatuses.expired} value={ready ? formatInt(count("expired")) : "—"} icon={AlertTriangle} tone="danger" />
          <KPICard label={L.batchStatuses.locked} value={ready ? formatInt(count("locked")) : "—"} icon={Lock} tone="neutral" />
        </KPIGrid>
      }
    />
  );
}
