"use client";

import Link from "next/link";
import { ClipboardCheck, Clock, Hourglass, PlayCircle } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { OrderLink, PriorityBadge, WorkOrderStatusBadge } from "@/components/manufacturing/order-badges";
import { Can } from "@/components/shell/can";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, formatHours, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { ProductionOrder, WorkOrder } from "@/lib/types/manufacturing";
import { cn } from "@/lib/utils";

const C = labels.confirmations;
const F = C.fields;

interface WoRow {
  key: string;
  order: ProductionOrder;
  wo: WorkOrder;
  instructions: string;
}

const actualH = (w: WorkOrder) => w.actual.machineH || w.actual.runH;

export default function WorkOrdersBoard() {
  const status = useData((s) => s.status);
  const orders = useData((s) => s.productionOrders);
  const boms = useData((s) => s.boms);
  const centers = useData((s) => s.workCenters);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const centerName = useMemo(() => new Map(centers.map((c) => [c.id, c.name])), [centers]);

  const rows = useMemo<WoRow[]>(
    () =>
      orders
        .filter((o) => ["released", "in_progress", "produced", "closed"].includes(o.status))
        .flatMap((o) => {
          const bom = boms.find((b) => b.id === o.bomId);
          return o.workOrders.map((wo) => ({ key: `${o.id}:${wo.seq}`, order: o, wo, instructions: bom?.operations.find((x) => x.seq === wo.seq)?.instructions ?? "" }));
        })
        // Priority first (urgent), then the planned start.
        .sort((a, b) => (a.order.priority === b.order.priority ? a.order.plannedStart.localeCompare(b.order.plannedStart) : a.order.priority === "urgent" ? -1 : 1)),
    [orders, boms],
  );

  const columns = useMemo<Column<WoRow>[]>(
    () => [
      { id: "order", header: F.order, fixed: true, value: (r) => r.order.number, cell: (r) => <OrderLink id={r.order.id} number={r.order.number} /> },
      { id: "priority", header: F.priority, groupable: true, value: (r) => r.order.priority, cell: (r) => <PriorityBadge priority={r.order.priority} /> },
      { id: "product", header: F.product, groupable: true, value: (r) => lk.items.get(r.order.productItemId)?.name ?? "", cell: (r) => <span className="whitespace-nowrap">{lk.items.get(r.order.productItemId)?.name}</span> },
      { id: "operation", header: F.operation, value: (r) => `${r.wo.seq} ${r.wo.name}`, cell: (r) => <span className="whitespace-nowrap"><span className="font-mono text-xs text-muted-foreground">{r.wo.seq}</span> {r.wo.name}</span> },
      { id: "center", header: F.center, groupable: true, value: (r) => centerName.get(r.wo.workCenterId) ?? "" },
      { id: "start", header: F.start, value: (r) => r.order.plannedStart, cell: (r) => <span className="tabular-nums">{formatDate(r.order.plannedStart)}</span> },
      { id: "planned", header: F.planned, align: "end", value: (r) => r.order.qty, cell: (r) => <span className="tabular-nums">{formatQty(r.order.qty)}</span> },
      { id: "confirmed", header: F.confirmed, align: "end", value: (r) => r.wo.actual.good, cell: (r) => <span className="tabular-nums">{r.wo.actual.good || r.wo.actual.scrap ? `${formatQty(r.wo.actual.good)} / ${formatQty(r.wo.actual.scrap)}` : "—"}</span> },
      { id: "plannedTime", header: F.plannedTime, align: "end", value: (r) => r.wo.plannedRunH, cell: (r) => <span className="tabular-nums">{formatHours(r.wo.plannedRunH)}</span> },
      { id: "actualTime", header: F.actualTime, align: "end", value: (r) => actualH(r.wo), cell: (r) => <span className="tabular-nums">{actualH(r.wo) ? formatHours(actualH(r.wo)) : "—"}</span> },
      { id: "instructions", header: F.instructions, hidden: true, value: (r) => r.instructions, cell: (r) => <span className="line-clamp-2 max-w-72 text-xs text-muted-foreground">{r.instructions || "—"}</span> },
      { id: "status", header: F.status, groupable: true, value: (r) => labels.productionOrders.workOrderStatuses[r.wo.status], cell: (r) => <WorkOrderStatusBadge status={r.wo.status} /> },
      {
        id: "action",
        header: "",
        fixed: true,
        cell: (r) => {
          const can = r.wo.status === "ready" || r.wo.status === "in_progress";
          return (
            <Can perm="Manufacturing.Confirmations.Create">
              {(allowed) =>
                allowed && can ? (
                  <Link href={`/manufacturing/confirmations/new?order=${r.order.id}&seq=${r.wo.seq}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "gap-1")} onClick={(e) => e.stopPropagation()}>
                    <ClipboardCheck className="size-3.5" />
                    {C.confirm}
                  </Link>
                ) : (
                  <span className={cn(buttonVariants({ size: "sm", variant: "outline" }), "pointer-events-none gap-1 opacity-50")} title={allowed ? C.cantConfirm : undefined}>
                    <ClipboardCheck className="size-3.5" />
                    {C.confirm}
                  </span>
                )
              }
            </Can>
          );
        },
      },
    ],
    [lk, centerName],
  );

  const tabs: StatusTab<WoRow>[] = [
    { key: "ready", label: C.tabs.ready, filter: (r) => r.wo.status === "ready" },
    { key: "in_progress", label: C.tabs.in_progress, filter: (r) => r.wo.status === "in_progress" },
    { key: "waiting", label: C.tabs.waiting, filter: (r) => r.wo.status === "waiting" },
    { key: "done", label: C.tabs.done, filter: (r) => r.wo.status === "done" },
  ];

  const filters: ListFilter<WoRow>[] = [
    { id: "center", label: C.filters.center, options: centers.filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.name })), match: (r, v) => v.includes(r.wo.workCenterId) },
    { id: "order", label: C.filters.order, options: (list) => [...new Map(list.map((r) => [r.order.id, r.order.number])).entries()].map(([value, label]) => ({ value, label })), match: (r, v) => v.includes(r.order.id) },
  ];

  const ready = status === "ready";
  const count = (st: WorkOrder["status"]) => rows.filter((r) => r.wo.status === st).length;
  const byCenter = (st: WorkOrder["status"]) =>
    [...rows.filter((r) => r.wo.status === st).reduce((m, r) => m.set(r.wo.workCenterId, (m.get(r.wo.workCenterId) ?? 0) + 1), new Map<string, number>())]
      .map(([id, n]) => `${centerName.get(id)} ${n}`)
      .join(" · ");

  return (
    <ListPage
      rows={ready ? rows : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.key}
      rowHref={(r) => `/manufacturing/production-orders/${r.order.id}`}
      tabs={tabs}
      filters={filters}
      search={(r) => `${r.order.number} ${lk.items.get(r.order.productItemId)?.name ?? ""} ${r.wo.name}`}
      searchPlaceholder={C.searchWorkOrders}
      empty={C.empty}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={C.kpi.readyWo} value={ready ? String(count("ready")) : "—"} hint={byCenter("ready")} icon={PlayCircle} tone="success" />
          <KPICard label={C.kpi.inProgressWo} value={ready ? String(count("in_progress")) : "—"} hint={byCenter("in_progress")} icon={Clock} tone="info" />
          <KPICard label={C.tabs.waiting} value={ready ? String(count("waiting")) : "—"} icon={Hourglass} tone="warning" />
          <KPICard label={C.tabs.done} value={ready ? String(count("done")) : "—"} icon={ClipboardCheck} tone="violet" />
        </KPIGrid>
      }
    />
  );
}
