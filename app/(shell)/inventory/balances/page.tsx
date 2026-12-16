"use client";

import { AlertTriangle, Boxes, Factory, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { Modal } from "@/components/common/modal";
import { SimpleTable } from "@/components/common/simple-table";
import { EmptyState } from "@/components/common/states";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter } from "@/components/data-table/types";
import { batchState } from "@/components/inventory/stock-badges";
import { OrderLink, OrderStatusBadge } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { availableQty, committed, expectedQty, isOpen, needQty } from "@/lib/engine/reservation";
import { formatAmount, formatInt, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { InventoryBalance } from "@/lib/types/inventory";

const L = labels.inventory;
const F = L.fields;

interface Row extends InventoryBalance {
  key: string;
  committed: number;
  available: number;
  expected: number;
  value: number;
}

export default function BalancesPage() {
  const status = useData((s) => s.status);
  const balances = useData((s) => s.balances);
  const orders = useData((s) => s.productionOrders);
  const batches = useData((s) => s.batches);
  const reference = useData((s) => s.reference);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const [detail, setDetail] = useState<Row | null>(null);

  const rows = useMemo<Row[]>(() => {
    const items = reference?.items ?? [];
    const keys = new Map(balances.map((b) => [`${b.itemId}|${b.warehouseId}`, b]));
    // Products expected from open orders may have no balance row yet.
    for (const o of orders) if (isOpen(o) && !keys.has(`${o.productItemId}|${o.receiptWarehouseId}`)) keys.set(`${o.productItemId}|${o.receiptWarehouseId}`, { itemId: o.productItemId, warehouseId: o.receiptWarehouseId, onHand: 0, avgCost: 0 });
    return [...keys.entries()].map(([key, b]) => ({
      ...b,
      key,
      committed: committed(orders, b.itemId, b.warehouseId),
      available: availableQty(balances, orders, b.itemId, b.warehouseId),
      expected: expectedQty(orders, items, b.itemId, b.warehouseId),
      value: Math.round(b.onHand * b.avgCost * 100) / 100,
    }));
  }, [balances, orders, reference]);

  const unit = (r: Row) => lk.uoms.get(lk.items.get(r.itemId)?.baseUomId ?? "")?.name ?? "";
  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        id: "item",
        header: F.item,
        fixed: true,
        groupable: true,
        value: (r) => lk.items.get(r.itemId)?.name ?? r.itemId,
        cell: (r) => (
          <span className="flex min-w-40 flex-col">
            <span className="font-medium">{lk.items.get(r.itemId)?.name}</span>
            <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">{lk.items.get(r.itemId)?.code}</span>
          </span>
        ),
      },
      { id: "warehouse", header: F.warehouse, groupable: true, value: (r) => lk.warehouses.get(r.warehouseId)?.name ?? r.warehouseId },
      { id: "onHand", header: F.onHand, align: "end", value: (r) => r.onHand, cell: (r) => <span className="tabular-nums whitespace-nowrap">{formatQty(r.onHand)} <span className="text-xs text-muted-foreground">{unit(r)}</span></span> },
      {
        id: "committed",
        header: F.committed,
        align: "end",
        value: (r) => r.committed,
        cell: (r) =>
          r.committed > 0 ? (
            <button type="button" className="tabular-nums text-primary hover:underline" onClick={(e) => { e.stopPropagation(); setDetail(r); }}>
              {formatQty(r.committed)}
            </button>
          ) : (
            <span className="tabular-nums text-muted-foreground">0</span>
          ),
      },
      { id: "available", header: F.available, align: "end", value: (r) => r.available, cell: (r) => <span className="tabular-nums font-medium">{formatQty(r.available)}</span> },
      { id: "expected", header: F.expected, align: "end", value: (r) => r.expected, cell: (r) => <span className="tabular-nums">{r.expected ? formatQty(r.expected) : "—"}</span> },
      { id: "costMethod", header: F.costMethod, groupable: true, value: (r) => L.costMethods[lk.items.get(r.itemId)?.costMethod ?? ""] ?? "" },
      { id: "avgCost", header: F.avgCost, align: "end", value: (r) => r.avgCost, cell: (r) => <span className="tabular-nums">{formatUnitCost(r.avgCost)}</span> },
      { id: "value", header: F.value, align: "end", value: (r) => r.value, sum: (r) => r.value, sumFormat: (n) => formatAmount(n), cell: (r) => <span className="tabular-nums">{formatAmount(r.value)}</span> },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lk],
  );

  const filters: ListFilter<Row>[] = [
    { id: "warehouse", label: L.filters.warehouse, options: (rs) => [...new Set(rs.map((r) => r.warehouseId))].map((v) => ({ value: v, label: lk.warehouses.get(v)?.name ?? v })), match: (r, v) => v.includes(r.warehouseId) },
    { id: "committed", label: L.filters.hasCommitted, options: [{ value: "yes", label: labels.common.yes }], match: (r) => r.committed > 0 },
    { id: "expected", label: L.filters.hasExpected, options: [{ value: "yes", label: labels.common.yes }], match: (r) => r.expected > 0 },
  ];

  const ready = status === "ready";
  const holders = detail
    ? orders.flatMap((o) => (isOpen(o) ? o.components.filter((l) => l.itemId === detail.itemId && l.issueWarehouseId === detail.warehouseId && (l.reservedQty > 0 || needQty(l) > 0)).map((l) => ({ o, l })) : []))
    : [];
  const badBatches = batches.filter((b) => ["expired", "locked"].includes(batchState(b, TODAY))).length;

  return (
    <>
      <ListPage
        rows={ready ? rows : undefined}
        loading={status === "loading" || status === "idle"}
        error={status === "error"}
        onRetry={load}
        columns={columns}
        getRowId={(r) => r.key}
        filters={filters}
        search={(r) => `${lk.items.get(r.itemId)?.name ?? ""} ${lk.items.get(r.itemId)?.code ?? ""} ${lk.warehouses.get(r.warehouseId)?.name ?? ""}`}
        searchPlaceholder={L.searchBalances}
        defaultSort={{ id: "item", dir: "asc" }}
        kpis={
          <KPIGrid className="xl:grid-cols-4">
            <KPICard label={L.kpi.stockValue} value={ready ? formatAmount(rows.reduce((s, r) => s + r.value, 0)) : "—"} icon={Wallet} tone="violet" />
            <KPICard label={L.kpi.itemsCommitted} value={ready ? formatInt(rows.filter((r) => r.committed > 0).length) : "—"} icon={Boxes} tone="info" />
            <KPICard label={L.kpi.expected} value={ready ? formatInt(rows.filter((r) => r.expected > 0).length) : "—"} hint={ready ? L.kpi.units(formatInt(rows.reduce((s, r) => s + r.expected, 0))) : undefined} icon={Factory} tone="success" />
            <KPICard label={L.kpi.expiredBatches} value={ready ? formatInt(badBatches) : "—"} icon={AlertTriangle} tone="warning" />
          </KPIGrid>
        }
      />
      {detail && (
        <Modal open onOpenChange={(o) => !o && setDetail(null)} size="lg" title={L.reservationDetail(lk.items.get(detail.itemId)?.name ?? "", lk.warehouses.get(detail.warehouseId)?.name ?? "")}>
          {holders.length ? (
            <SimpleTable
              head={[F.order, labels.productionOrders.fields.status, labels.productionOrders.fields.priority, labels.productionOrders.fields.plannedStart, F.planned, F.issued, F.reserved, F.waiting]}
              align={["start", "start", "start", "start", "end", "end", "end", "end"]}
              rows={holders.map(({ o, l }) => [
                <OrderLink key="o" id={o.id} number={o.number} />,
                <OrderStatusBadge key="s" status={o.status} />,
                labels.productionOrders.priorities[o.priority],
                <span key="d" className="tabular-nums">{o.plannedStart}</span>,
                <span key="p" className="tabular-nums">{formatQty(l.plannedQty)}</span>,
                <span key="i" className="tabular-nums">{formatQty(l.issuedQty)}</span>,
                <span key="r" className="tabular-nums font-medium">{formatQty(l.reservedQty)}</span>,
                <span key="w" className="tabular-nums text-warning">{formatQty(Math.max(0, needQty(l) - l.reservedQty))}</span>,
              ])}
            />
          ) : (
            <EmptyState title={L.noReservations} body={null} />
          )}
        </Modal>
      )}
    </>
  );
}
