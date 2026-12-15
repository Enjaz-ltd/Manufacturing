"use client";

import Link from "next/link";
import { Archive, CircleDashed, Ghost, Layers, PackageX, Wallet } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { BomStatusBadge, BomTypeLabel, DefaultBadge } from "@/components/manufacturing/bom-badges";
import { tryUnitCost } from "@/lib/engine/bom-cost";
import { defaultActiveBom } from "@/lib/engine/explode";
import { formatDate, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useBomContext } from "@/lib/store/boms";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { Bom } from "@/lib/types/manufacturing";

const L = labels.boms;
const F = L.fields;

type Row = Bom & { unitCost: number | null };

export default function BomsList() {
  const status = useData((s) => s.status);
  const boms = useData((s) => s.boms);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const ctx = useBomContext();

  const rows = useMemo<Row[]>(() => (ctx ? boms.map((b) => ({ ...b, unitCost: tryUnitCost(b, ctx) })) : []), [boms, ctx]);
  const productName = (id: string) => lk.items.get(id)?.name ?? id;
  const uomName = (id: string) => lk.uoms.get(id)?.name ?? id;

  const columns: Column<Row>[] = [
    {
      id: "code",
      header: F.code,
      fixed: true,
      value: (r) => r.code,
      cell: (r) => (
        <Link href={`/manufacturing/boms/${r.id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
          {r.code}
        </Link>
      ),
    },
    {
      id: "product",
      header: L.short.product,
      fixed: true,
      groupable: true,
      value: (r) => productName(r.productItemId),
      cell: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{productName(r.productItemId)}</div>
          {r.name !== productName(r.productItemId) && <div className="truncate text-xs text-muted-foreground">{r.name}</div>}
        </div>
      ),
    },
    { id: "version", header: L.short.version, align: "center", value: (r) => r.version, cell: (r) => <span className="font-mono text-xs">v{r.version}</span> },
    { id: "type", header: F.type, groupable: true, value: (r) => L.types[r.type], cell: (r) => <BomTypeLabel type={r.type} /> },
    { id: "status", header: F.status, groupable: true, value: (r) => L.statuses[r.status], cell: (r) => <BomStatusBadge status={r.status} /> },
    { id: "default", header: F.isDefault, value: (r) => (r.isDefault ? 1 : 0), cell: (r) => (r.isDefault ? <DefaultBadge /> : <span className="text-muted-foreground">—</span>) },
    { id: "base", header: L.short.base, align: "end", value: (r) => r.baseQty, cell: (r) => `${formatQty(r.baseQty)} ${uomName(r.uomId)}` },
    { id: "policy", header: F.consumptionPolicy, groupable: true, value: (r) => (r.type === "phantom" ? "—" : L.policies[r.consumptionPolicy]) },
    { id: "components", header: L.short.components, align: "end", value: (r) => r.components.length },
    { id: "operations", header: L.short.operations, align: "end", value: (r) => r.operations.length },
    {
      id: "unitCost",
      header: L.short.unitCost,
      align: "end",
      value: (r) => (r.type === "phantom" ? -1 : r.unitCost ?? -1),
      cell: (r) => (r.type === "phantom" ? <span className="text-muted-foreground">—</span> : <span className="tabular-nums">{formatUnitCost(r.unitCost)}</span>),
    },
    {
      id: "activated",
      header: L.short.activated,
      value: (r) => r.activatedAt ?? "",
      cell: (r) =>
        r.activatedAt ? (
          <div className="text-xs">
            <div>{r.activatedBy}</div>
            <div className="text-muted-foreground">{formatDate(r.activatedAt)}</div>
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];

  const tabs: StatusTab<Row>[] = [
    { key: "all", label: labels.common.all },
    { key: "draft", label: L.statuses.draft, filter: (r) => r.status === "draft" },
    { key: "active", label: L.statuses.active, filter: (r) => r.status === "active" },
    { key: "archived", label: L.statuses.archived, filter: (r) => r.status === "archived" },
  ];

  const filters: ListFilter<Row>[] = [
    {
      id: "product",
      label: L.filters.product,
      options: (rs) => [...new Set(rs.map((r) => r.productItemId))].map((id) => ({ value: id, label: productName(id) })),
      match: (r, v) => v.includes(r.productItemId),
    },
    { id: "type", label: L.filters.type, options: Object.entries(L.types).map(([value, label]) => ({ value, label })), match: (r, v) => v.includes(r.type) },
    {
      id: "default",
      label: L.filters.isDefault,
      options: [
        { value: "yes", label: labels.common.yes },
        { value: "no", label: labels.common.no },
      ],
      match: (r, v) => v.includes(r.isDefault ? "yes" : "no"),
    },
    { id: "policy", label: L.filters.policy, options: Object.entries(L.policies).map(([value, label]) => ({ value, label })), match: (r, v) => r.type !== "phantom" && v.includes(r.consumptionPolicy) },
  ];

  const ready = status === "ready" && !!ctx;
  const kpi = useMemo(() => {
    if (!ctx) return null;
    // Products = finished/semi items that are active; KPI counts those without a default active BOM.
    const products = ctx.items.filter((i) => i.isActive && (i.category === "finished" || i.category === "semi"));
    const defaults = products.map((p) => defaultActiveBom(boms, p.id)).filter((b): b is Bom => !!b && b.type === "manufacture");
    const costs = defaults.map((b) => rows.find((r) => r.id === b.id)?.unitCost).filter((c): c is number => c != null);
    return {
      active: boms.filter((b) => b.status === "active").length,
      draft: boms.filter((b) => b.status === "draft").length,
      archived: boms.filter((b) => b.status === "archived").length,
      noDefault: products.filter((p) => !defaultActiveBom(boms, p.id)).length,
      phantom: boms.filter((b) => b.type === "phantom" && b.status === "active").length,
      avg: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : null,
    };
  }, [ctx, boms, rows]);

  return (
    <ListPage
      rows={ready ? rows : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/manufacturing/boms/${r.id}`}
      tabs={tabs}
      filters={filters}
      search={(r) => `${r.code} ${r.name} ${productName(r.productItemId)} ${lk.items.get(r.productItemId)?.code ?? ""}`}
      searchPlaceholder={L.searchPlaceholder}
      addHref="/manufacturing/boms/new"
      addPerm="Manufacturing.Boms.Create"
      defaultSort={{ id: "code", dir: "asc" }}
      rowClassName={(r) => (r.status === "archived" ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-6">
          <KPICard label={L.kpi.active} value={kpi ? kpi.active : "—"} icon={Layers} tone="success" />
          <KPICard label={L.kpi.draft} value={kpi ? kpi.draft : "—"} icon={CircleDashed} tone="warning" />
          <KPICard label={L.kpi.archived} value={kpi ? kpi.archived : "—"} icon={Archive} tone="neutral" />
          <KPICard label={L.kpi.noDefault} value={kpi ? kpi.noDefault : "—"} icon={PackageX} tone={kpi?.noDefault ? "danger" : "neutral"} />
          <KPICard label={L.kpi.phantom} value={kpi ? kpi.phantom : "—"} icon={Ghost} tone="violet" />
          <KPICard label={L.kpi.avgUnitCost} value={kpi ? formatUnitCost(kpi.avg) : "—"} hint={labels.app.currency} icon={Wallet} tone="info" />
        </KPIGrid>
      }
    />
  );
}
