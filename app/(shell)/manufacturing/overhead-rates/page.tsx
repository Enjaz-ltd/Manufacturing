"use client";

import Link from "next/link";
import { Clock, Cog, Factory, Percent, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { Section } from "@/components/documents/document-layout";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { OverheadSimulator, RateValue, ScopeLabel, useScopeRefName } from "@/components/manufacturing/overhead-parts";
import { ActiveBadge } from "@/components/manufacturing/work-center-badges";
import { TODAY } from "@/lib/clock";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { OverheadRate } from "@/lib/types/manufacturing";

const L = labels.overheadRates;
const F = L.fields;

export default function OverheadRatesList() {
  const status = useData((s) => s.status);
  const rates = useData((s) => s.overheadRates);
  const orders = useData((s) => s.productionOrders);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const refName = useScopeRefName();
  const [simProduct, setSimProduct] = useState<string | null>("itm-aj1l");
  const [simCenter, setSimCenter] = useState<string | null>("wc-washing");

  const columns = useMemo<Column<OverheadRate>[]>(
    () => [
      {
        id: "code",
        header: F.code,
        fixed: true,
        value: (r) => r.code,
        cell: (r) => (
          <Link href={`/manufacturing/overhead-rates/${r.id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
            {r.code}
          </Link>
        ),
      },
      { id: "name", header: F.name, fixed: true, value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
      { id: "basis", header: F.basis, groupable: true, value: (r) => L.bases[r.basis] },
      { id: "rate", header: F.rate, align: "end", value: (r) => r.rate, cell: (r) => <RateValue basis={r.basis} rate={r.rate} /> },
      { id: "scope", header: F.scope, groupable: true, value: (r) => `${L.scopes[r.scope]} ${refName(r.scope, r.scopeRefId) ?? ""}`, cell: (r) => <ScopeLabel scope={r.scope} refId={r.scopeRefId} /> },
      {
        id: "account",
        header: F.absorptionAccount,
        value: (r) => r.absorptionAccount,
        cell: (r) => (
          <span className="whitespace-nowrap">
            <span className="font-mono text-xs">{r.absorptionAccount}</span> <span className="text-xs text-muted-foreground">{lk.accounts.get(r.absorptionAccount)?.name}</span>
          </span>
        ),
      },
      { id: "cc", header: F.costCenterId, value: (r) => (r.costCenterId ? lk.costCenters.get(r.costCenterId)?.name : "—") },
      { id: "active", header: F.isActive, value: (r) => (r.isActive ? 1 : 0), cell: (r) => <ActiveBadge active={r.isActive} /> },
    ],
    [lk, refName],
  );

  const tabs: StatusTab<OverheadRate>[] = [
    { key: "all", label: labels.common.all },
    { key: "active", label: labels.common.active, filter: (r) => r.isActive },
    { key: "inactive", label: labels.common.inactive, filter: (r) => !r.isActive },
  ];
  const filters: ListFilter<OverheadRate>[] = [
    { id: "basis", label: L.filters.basis, options: Object.entries(L.bases).map(([value, label]) => ({ value, label })), match: (r, v) => v.includes(r.basis) },
    { id: "scope", label: L.filters.scope, options: Object.entries(L.scopes).map(([value, label]) => ({ value, label })), match: (r, v) => v.includes(r.scope) },
  ];

  const ready = status === "ready";
  const active = rates.filter((r) => r.isActive);
  const count = (b: string[]) => active.filter((r) => b.includes(r.basis)).length;
  // Overhead is fixed in the planned cost at release (PO-5); the actual one comes with closings.
  const plannedMonth = orders.filter((o) => o.status !== "cancelled" && o.releasedAt?.startsWith(TODAY.slice(0, 7))).reduce((sum, o) => sum + (o.plannedCost?.totals.overhead ?? 0), 0);

  return (
    <div className="space-y-4 pb-4">
      <ListPage
        rows={ready ? rates : undefined}
        loading={status === "loading" || status === "idle"}
        error={status === "error"}
        onRetry={load}
        columns={columns}
        getRowId={(r) => r.id}
        rowHref={(r) => `/manufacturing/overhead-rates/${r.id}`}
        tabs={tabs}
        filters={filters}
        search={(r) => `${r.code} ${r.name}`}
        searchPlaceholder={L.searchPlaceholder}
        addHref="/manufacturing/overhead-rates/new"
        addPerm="Manufacturing.OverheadRates.Create"
        defaultSort={{ id: "code", dir: "asc" }}
        rowClassName={(r) => (r.isActive ? undefined : "text-muted-foreground")}
        kpis={
          <KPIGrid>
            <KPICard label={L.kpi.active} value={ready ? active.length : "—"} hint={ready ? `${labels.common.of} ${rates.length}` : undefined} icon={Percent} tone="success" />
            <KPICard label={L.kpi.byBasis(L.bases.machine_hours)} value={ready ? count(["machine_hours"]) : "—"} icon={Cog} tone="violet" />
            <KPICard label={L.kpi.byBasis(`${L.bases.labor_hours} / ${L.bases.labor_cost}`)} value={ready ? count(["labor_hours", "labor_cost"]) : "—"} icon={Clock} tone="info" />
            <KPICard label={L.kpi.byBasis(`${L.bases.material_cost} / ${L.bases.produced_qty} / ${L.bases.per_document}`)} value={ready ? count(["material_cost", "produced_qty", "per_document", "machine_cost"]) : "—"} icon={Wallet} tone="neutral" />
            <KPICard label={L.kpi.plannedMonth} value={ready ? formatAmount(plannedMonth) : "—"} hint={ready ? L.kpi.plannedMonthHint : undefined} icon={Factory} tone="brand" />
          </KPIGrid>
        }
      />
      {ready && (
        <div className="px-4">
          <Section title={L.simulator.title} bodyClassName="p-0">
            <OverheadSimulator productId={simProduct} workCenterId={simCenter} onProduct={setSimProduct} onWorkCenter={setSimCenter} />
          </Section>
        </div>
      )}
    </div>
  );
}
