"use client";

import { AlarmClock, Boxes, CircleDashed, Factory, Flame, Wallet } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { AvailabilityBadge, NoReservationBadge, OrderLink, OrderStatusBadge, OverdueBadge, PriorityBadge, ReadyBadge } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { isOpen } from "@/lib/engine/reservation";
import { formatAmount, formatDate, formatInt, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { isOverdue, remainingOf, useAvailabilityMap } from "@/lib/store/orders";
import type { ProductionOrder } from "@/lib/types/manufacturing";

const L = labels.productionOrders;
const F = L.fields;
const MONTH = TODAY.slice(0, 7);

function weekRange(d: string): [string, string] {
  const t = new Date(d + "T00:00:00Z");
  const start = new Date(t);
  start.setUTCDate(t.getUTCDate() - t.getUTCDay()); // week starts Sunday
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 6);
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}
const [W0, W1] = weekRange(TODAY);

export default function ProductionOrdersList() {
  const status = useData((s) => s.status);
  const orders = useData((s) => s.productionOrders);
  const boms = useData((s) => s.boms);
  const centers = useData((s) => s.workCenters);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const avail = useAvailabilityMap();
  const numberOf = useMemo(() => new Map(orders.map((o) => [o.id, o.number])), [orders]);

  /** Work centers of an order: its work orders, or its BOM's operations for drafts */
  const centersOf = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const o of orders) m.set(o.id, o.workOrders.length ? o.workOrders.map((w) => w.workCenterId) : (boms.find((b) => b.id === o.bomId)?.operations.map((x) => x.workCenterId) ?? []));
    return m;
  }, [orders, boms]);

  const unit = (o: ProductionOrder) => lk.uoms.get(o.uomId)?.name ?? "";
  const productName = (o: ProductionOrder) => lk.items.get(o.productItemId)?.name ?? o.productItemId;

  const columns = useMemo<Column<ProductionOrder>[]>(
    () => [
      { id: "number", header: F.number, fixed: true, value: (o) => o.number, cell: (o) => <OrderLink id={o.id} number={o.number} /> },
      { id: "date", header: F.date, value: (o) => o.date, cell: (o) => <span className="tabular-nums">{formatDate(o.date)}</span> },
      {
        id: "product",
        header: F.product,
        fixed: true,
        groupable: true,
        value: (o) => productName(o),
        cell: (o) => (
          <span className="flex min-w-40 flex-col">
            <span className="font-medium">{productName(o)}</span>
            <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">{lk.items.get(o.productItemId)?.code}</span>
          </span>
        ),
      },
      { id: "qty", header: F.qty, align: "end", value: (o) => o.qty, sum: (o) => o.qty, sumFormat: (n) => formatInt(n), cell: (o) => <span className="tabular-nums whitespace-nowrap">{formatQty(o.qty)} <span className="text-xs text-muted-foreground">{unit(o)}</span></span> },
      { id: "received", header: F.received, align: "end", value: (o) => o.receivedQty, sum: (o) => o.receivedQty, sumFormat: (n) => formatInt(n), cell: (o) => <span className="tabular-nums">{formatQty(o.receivedQty)}</span> },
      { id: "remaining", header: F.remaining, align: "end", value: (o) => remainingOf(o), sum: (o) => remainingOf(o), sumFormat: (n) => formatInt(n), cell: (o) => <span className="tabular-nums">{formatQty(remainingOf(o))}</span> },
      { id: "start", header: F.plannedStart, value: (o) => o.plannedStart, cell: (o) => <span className="tabular-nums">{formatDate(o.plannedStart)}</span> },
      {
        id: "end",
        header: F.plannedEnd,
        value: (o) => o.plannedEnd,
        cell: (o) => (
          <span className="inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap">
            {formatDate(o.plannedEnd)}
            {isOverdue(o) && <OverdueBadge />}
          </span>
        ),
      },
      { id: "priority", header: F.priority, groupable: true, value: (o) => L.priorities[o.priority], cell: (o) => <PriorityBadge priority={o.priority} /> },
      { id: "status", header: F.status, groupable: true, value: (o) => L.statuses[o.status], cell: (o) => <OrderStatusBadge status={o.status} /> },
      {
        id: "availability",
        header: F.availability,
        groupable: true,
        value: (o) => (avail.get(o.id) ? L.availability[avail.get(o.id)!.overall] : "—"),
        cell: (o) => {
          if (o.noReservation && isOpen(o)) return <NoReservationBadge />;
          const a = avail.get(o.id);
          return a ? <AvailabilityBadge status={a.overall} /> : <span className="text-muted-foreground">—</span>;
        },
      },
      { id: "readiness", header: F.readiness, value: (o) => (avail.get(o.id) ? (avail.get(o.id)!.ready ? 1 : 0) : null), cell: (o) => <ReadyBadge ready={avail.get(o.id)?.ready} /> },
      { id: "source", header: F.source, groupable: true, value: (o) => L.sources[o.source], cell: (o) => <span className="whitespace-nowrap">{L.sources[o.source]}{o.salesOrderRef && <span className="ms-1 font-mono text-[11px] text-muted-foreground" dir="ltr">{o.salesOrderRef}</span>}</span> },
      { id: "parent", header: F.parent, value: (o) => (o.parentOrderId ? numberOf.get(o.parentOrderId) : null), cell: (o) => (o.parentOrderId ? <OrderLink id={o.parentOrderId} number={numberOf.get(o.parentOrderId) ?? ""} /> : <span className="text-muted-foreground">—</span>) },
      { id: "cost", header: F.plannedCost, align: "end", value: (o) => o.plannedCost?.totals.total ?? null, sum: (o) => o.plannedCost?.totals.total ?? 0, sumFormat: (n) => formatAmount(n), cell: (o) => <span className="tabular-nums">{o.plannedCost ? formatAmount(o.plannedCost.totals.total) : "—"}</span> },
      { id: "unitCost", header: F.unitCost, align: "end", hidden: true, value: (o) => o.plannedCost?.unitCost ?? null, cell: (o) => <span className="tabular-nums">{o.plannedCost ? formatUnitCost(o.plannedCost.unitCost) : "—"}</span> },
      { id: "createdBy", header: F.createdBy, hidden: true, value: (o) => o.createdBy },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lk, avail, numberOf],
  );

  const tabs: StatusTab<ProductionOrder>[] = [
    { key: "all", label: labels.common.all },
    ...(["draft", "released", "in_progress", "produced", "closed", "cancelled"] as const).map((st) => ({ key: st, label: L.statuses[st], filter: (o: ProductionOrder) => o.status === st })),
  ];

  const filters: ListFilter<ProductionOrder>[] = [
    { id: "product", label: L.filters.product, options: (rows) => [...new Set(rows.map((o) => o.productItemId))].map((v) => ({ value: v, label: lk.items.get(v)?.name ?? v })), match: (o, v) => v.includes(o.productItemId) },
    { id: "priority", label: L.filters.priority, options: Object.entries(L.priorities).map(([value, label]) => ({ value, label })), match: (o, v) => v.includes(o.priority) },
    {
      id: "availability",
      label: L.filters.availability,
      options: [...Object.entries(L.availability).map(([value, label]) => ({ value, label })), { value: "noReservation", label: L.noReservation }],
      match: (o, v) => (o.noReservation && isOpen(o) ? v.includes("noReservation") : !!avail.get(o.id) && v.includes(avail.get(o.id)!.overall)),
    },
    {
      id: "readiness",
      label: L.filters.readiness,
      options: [{ value: "ready", label: L.readiness.ready }, { value: "notReady", label: L.readiness.notReady }],
      match: (o, v) => !!avail.get(o.id) && v.includes(avail.get(o.id)!.ready ? "ready" : "notReady"),
    },
    { id: "source", label: L.filters.source, options: Object.entries(L.sources).map(([value, label]) => ({ value, label })), match: (o, v) => v.includes(o.source) },
    { id: "workCenter", label: L.filters.workCenter, options: centers.map((w) => ({ value: w.id, label: w.name })), match: (o, v) => (centersOf.get(o.id) ?? []).some((c) => v.includes(c)) },
    {
      id: "date",
      label: L.filters.date,
      options: Object.entries(L.dateRanges).map(([value, label]) => ({ value, label })),
      match: (o, v) =>
        v.some((r) =>
          r === "overdue" ? isOverdue(o) : r === "thisWeek" ? o.plannedStart >= W0 && o.plannedStart <= W1 : r === "thisMonth" ? o.plannedStart.startsWith(MONTH) : r === "earlier" ? o.plannedStart.slice(0, 7) < MONTH : o.plannedStart.slice(0, 7) > MONTH,
        ),
    },
  ];

  const ready = status === "ready";
  const open = orders.filter(isOpen);
  const notReady = open.filter((o) => avail.get(o.id) && !avail.get(o.id)!.ready).length;
  const urgent = open.filter((o) => o.priority === "urgent").length;
  const overdue = orders.filter(isOverdue).length;
  const month = orders.filter((o) => o.status !== "cancelled" && o.plannedEnd.startsWith(MONTH));
  const plannedMonth = month.reduce((s, o) => s + o.qty, 0);
  const receivedMonth = month.reduce((s, o) => s + o.receivedQty, 0);
  const wip = orders.filter((o) => o.status === "in_progress").reduce((s, o) => s + (o.plannedCost?.totals.total ?? 0) * (1 - o.receivedQty / o.qty), 0);

  return (
    <ListPage
      rows={ready ? orders : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(o) => o.id}
      rowHref={(o) => `/manufacturing/production-orders/${o.id}`}
      tabs={tabs}
      filters={filters}
      search={(o) => `${o.number} ${productName(o)} ${lk.items.get(o.productItemId)?.code ?? ""} ${o.salesOrderRef ?? ""}`}
      searchPlaceholder={L.searchPlaceholder}
      addHref="/manufacturing/production-orders/new"
      addPerm="Manufacturing.ProductionOrders.Create"
      defaultSort={{ id: "number", dir: "desc" }}
      selectable
      rowClassName={(o) => (o.status === "cancelled" ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-6">
          <KPICard label={L.kpi.open} value={ready ? open.length : "—"} hint={ready ? `${L.kpi.draft}: ${orders.filter((o) => o.status === "draft").length}` : undefined} icon={Factory} tone="info" />
          <KPICard label={L.kpi.notReady} value={ready ? notReady : "—"} icon={CircleDashed} tone="warning" />
          <KPICard label={L.kpi.urgent} value={ready ? urgent : "—"} icon={Flame} tone="danger" />
          <KPICard label={L.kpi.overdue} value={ready ? overdue : "—"} icon={AlarmClock} tone="danger" />
          <KPICard label={L.kpi.plannedVsReceived} value={ready ? `${formatInt(receivedMonth)} / ${formatInt(plannedMonth)}` : "—"} icon={Boxes} tone="success" />
          <KPICard label={L.kpi.wip} value={ready ? formatAmount(wip) : "—"} hint={L.kpi.wipHint} icon={Wallet} tone="violet" />
        </KPIGrid>
      }
    />
  );
}
