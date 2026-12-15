"use client";

import Link from "next/link";
import { Activity, Clock4, Cog, Factory, PauseCircle, Wrench } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { ActiveBadge, WorkCenterTypeLabel } from "@/components/manufacturing/work-center-badges";
import { formatAmount, formatDate, formatInt } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { WorkCenter } from "@/lib/types/manufacturing";

const L = labels.workCenters;
const F = L.fields;

export default function WorkCentersList() {
  const status = useData((s) => s.status);
  const centers = useData((s) => s.workCenters);
  const load = useData((s) => s.load);
  const lk = useLookups();

  const columns = useMemo<Column<WorkCenter>[]>(
    () => [
      {
        id: "code",
        header: F.code,
        fixed: true,
        value: (r) => r.code,
        cell: (r) => (
          <Link href={`/manufacturing/work-centers/${r.id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
            {r.code}
          </Link>
        ),
      },
      { id: "name", header: F.name, fixed: true, value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
      { id: "type", header: F.type, value: (r) => r.type, groupable: true, groupLabel: (v) => L.types[v as WorkCenter["type"]], cell: (r) => <WorkCenterTypeLabel type={r.type} /> },
      { id: "zone", header: F.zoneId, value: (r) => (r.zoneId ? lk.zones.get(r.zoneId)?.name : "—"), groupable: true },
      { id: "costCenter", header: F.costCenterId, value: (r) => lk.costCenters.get(r.costCenterId)?.name, groupable: true },
      { id: "workers", header: L.short.workers, align: "end", value: (r) => r.defaultWorkers, cell: (r) => formatInt(r.defaultWorkers) },
      {
        id: "setup",
        header: L.short.setupCleanup,
        align: "end",
        value: (r) => r.setupMinutes + r.cleanupMinutes,
        cell: (r) => (
          <span className="tabular-nums">
            {r.setupMinutes} / {r.cleanupMinutes} <span className="text-muted-foreground">د</span>
          </span>
        ),
      },
      { id: "labor", header: L.short.laborRate, align: "end", value: (r) => r.laborRatePerHour, cell: (r) => formatAmount(r.laborRatePerHour) },
      { id: "machine", header: L.short.machineRate, align: "end", value: (r) => r.machineRatePerHour, cell: (r) => formatAmount(r.machineRatePerHour) },
      { id: "active", header: F.isActive, value: (r) => (r.isActive ? 1 : 0), cell: (r) => <ActiveBadge active={r.isActive} /> },
      { id: "createdAt", header: labels.common.createdAt, value: (r) => r.createdAt, cell: (r) => <span className="tabular-nums">{formatDate(r.createdAt)}</span> },
      { id: "createdBy", header: labels.common.createdBy, value: (r) => r.createdBy, hidden: true },
    ],
    [lk],
  );

  const tabs: StatusTab<WorkCenter>[] = [
    { key: "all", label: labels.common.all },
    { key: "active", label: labels.common.active, filter: (r) => r.isActive },
    { key: "inactive", label: labels.common.inactive, filter: (r) => !r.isActive },
  ];

  const filters: ListFilter<WorkCenter>[] = [
    {
      id: "type",
      label: F.type,
      options: (Object.keys(L.types) as WorkCenter["type"][]).map((t) => ({ value: t, label: L.types[t] })),
      match: (r, v) => v.includes(r.type),
    },
    {
      id: "zone",
      label: F.zoneId,
      options: [...lk.zones.values()].map((z) => ({ value: z.id, label: z.name })),
      match: (r, v) => !!r.zoneId && v.includes(r.zoneId),
    },
    {
      id: "cc",
      label: F.costCenterId,
      options: (rows) => [...new Set(rows.map((r) => r.costCenterId))].map((id) => ({ value: id, label: lk.costCenters.get(id)?.name ?? id })),
      match: (r, v) => v.includes(r.costCenterId),
    },
  ];

  const active = centers.filter((c) => c.isActive);
  const avg = (f: (w: WorkCenter) => number) => (active.length ? active.reduce((s, w) => s + f(w), 0) / active.length : 0);
  const ready = status === "ready";

  return (
    <ListPage
      rows={ready ? centers : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/manufacturing/work-centers/${r.id}`}
      tabs={tabs}
      filters={filters}
      search={(r) => `${r.code} ${r.name}`}
      searchPlaceholder={L.searchPlaceholder}
      addHref="/manufacturing/work-centers/new"
      addPerm="Manufacturing.WorkCenters.Create"
      defaultSort={{ id: "code", dir: "asc" }}
      rowClassName={(r) => (r.isActive ? undefined : "text-muted-foreground")}
      kpis={
        <KPIGrid className="xl:grid-cols-6">
          <KPICard label={L.kpi.active} value={ready ? active.length : "—"} icon={Factory} tone="success" />
          <KPICard label={L.kpi.inactive} value={ready ? centers.length - active.length : "—"} icon={PauseCircle} tone="neutral" />
          <KPICard label={L.kpi.avgLabor} value={ready ? formatAmount(avg((w) => w.laborRatePerHour)) : "—"} hint={L.perHour} icon={Wrench} tone="info" />
          <KPICard label={L.kpi.avgMachine} value={ready ? formatAmount(avg((w) => w.machineRatePerHour)) : "—"} hint={L.perHour} icon={Cog} tone="violet" />
          <KPICard label={L.kpi.openWorkOrders} value={ready ? 0 : "—"} icon={Activity} tone="warning" />
          <KPICard label={L.kpi.confirmedHours} value={ready ? "0.00" : "—"} hint="س" icon={Clock4} tone="brand" />
        </KPIGrid>
      }
    />
  );
}
