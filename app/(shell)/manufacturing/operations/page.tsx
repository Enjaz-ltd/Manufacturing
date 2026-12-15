"use client";

import Link from "next/link";
import { ClipboardCheck, Cog, Layers, ListChecks } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { Minutes, WorkersCell } from "@/components/manufacturing/operation-format";
import { ActiveBadge } from "@/components/manufacturing/work-center-badges";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { Operation } from "@/lib/types/manufacturing";

const L = labels.operations;
const F = L.fields;
const yesNo = [
  { value: "yes", label: labels.common.yes },
  { value: "no", label: labels.common.no },
];

export default function OperationsList() {
  const status = useData((s) => s.status);
  const operations = useData((s) => s.operations);
  const centers = useData((s) => s.workCenters);
  const boms = useData((s) => s.boms);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const wc = useMemo(() => new Map(centers.map((w) => [w.id, w])), [centers]);

  const columns = useMemo<Column<Operation>[]>(
    () => [
      {
        id: "code",
        header: F.code,
        fixed: true,
        value: (r) => r.code,
        cell: (r) => (
          <Link href={`/manufacturing/operations/${r.id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
            {r.code}
          </Link>
        ),
      },
      { id: "name", header: F.name, fixed: true, value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
      {
        id: "center",
        header: L.short.center,
        groupable: true,
        value: (r) => (r.defaultWorkCenterId ? wc.get(r.defaultWorkCenterId)?.name : "—"),
      },
      { id: "run", header: L.short.run, align: "end", value: (r) => r.runMinutes, cell: (r) => <Minutes value={r.runMinutes} /> },
      {
        id: "workers",
        header: L.short.workers,
        align: "end",
        value: (r) => r.workers ?? -1,
        cell: (r) => <WorkersCell op={r} centerWorkers={r.defaultWorkCenterId ? wc.get(r.defaultWorkCenterId)?.defaultWorkers : null} />,
      },
      { id: "machine", header: L.short.machine, align: "end", value: (r) => (r.usesMachine ? r.machineMinutes : -1), cell: (r) => (r.usesMachine ? <Minutes value={r.machineMinutes} /> : <span className="text-xs text-muted-foreground">{L.noMachine}</span>) },
      { id: "wait", header: L.short.wait, align: "end", value: (r) => r.waitMinutes, cell: (r) => <Minutes value={r.waitMinutes} muted /> },
      {
        id: "form",
        header: L.short.form,
        groupable: true,
        value: (r) => (r.qualityFormId ? lk.qualityForms.get(r.qualityFormId)?.name : "—"),
        cell: (r) => (r.qualityFormId ? lk.qualityForms.get(r.qualityFormId)?.name : <span className="text-muted-foreground">—</span>),
      },
      { id: "active", header: F.isActive, value: (r) => (r.isActive ? 1 : 0), cell: (r) => <ActiveBadge active={r.isActive} /> },
      { id: "createdBy", header: labels.common.createdBy, value: (r) => r.createdBy, hidden: true },
    ],
    [wc, lk],
  );

  const tabs: StatusTab<Operation>[] = [
    { key: "all", label: labels.common.all },
    { key: "active", label: labels.common.active, filter: (r) => r.isActive },
    { key: "inactive", label: labels.common.inactive, filter: (r) => !r.isActive },
  ];

  const filters: ListFilter<Operation>[] = [
    {
      id: "center",
      label: L.short.center,
      options: (rows) =>
        [...new Set(rows.map((r) => r.defaultWorkCenterId).filter(Boolean) as string[])].map((id) => ({ value: id, label: wc.get(id)?.name ?? id })),
      match: (r, v) => !!r.defaultWorkCenterId && v.includes(r.defaultWorkCenterId),
    },
    { id: "machine", label: L.filters.usesMachine, options: yesNo, match: (r, v) => v.includes(r.usesMachine ? "yes" : "no") },
    { id: "form", label: L.filters.hasForm, options: yesNo, match: (r, v) => v.includes(r.qualityFormId ? "yes" : "no") },
  ];

  const ready = status === "ready";
  const active = operations.filter((o) => o.isActive);

  return (
    <ListPage
      rows={ready ? operations : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/manufacturing/operations/${r.id}`}
      tabs={tabs}
      filters={filters}
      search={(r) => `${r.code} ${r.name}`}
      searchPlaceholder={L.searchPlaceholder}
      addHref="/manufacturing/operations/new"
      addPerm="Manufacturing.Operations.Create"
      defaultSort={{ id: "code", dir: "asc" }}
      rowClassName={(r) => (r.isActive ? undefined : "text-muted-foreground")}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={L.kpi.active} value={ready ? active.length : "—"} hint={ready ? `${labels.common.of} ${operations.length}` : undefined} icon={ListChecks} tone="success" />
          <KPICard label={L.kpi.withForm} value={ready ? active.filter((o) => o.qualityFormId).length : "—"} icon={ClipboardCheck} tone="info" />
          <KPICard label={L.kpi.withMachine} value={ready ? active.filter((o) => o.usesMachine).length : "—"} icon={Cog} tone="violet" />
          <KPICard label={L.kpi.bomUses} value={ready ? boms.filter((b) => b.status === "active").reduce((n, b) => n + b.operations.filter((o) => o.operationId).length, 0) : "—"} icon={Layers} tone="neutral" />
        </KPIGrid>
      }
    />
  );
}
