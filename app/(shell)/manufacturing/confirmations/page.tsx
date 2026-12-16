"use client";

import { Clock, Gauge, Percent, Wallet } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { CorrectionBadge } from "@/components/inventory/stock-badges";
import { ConfirmationLink, ConfirmationTypeBadge } from "@/components/manufacturing/confirmation-badges";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { confirmationKpis, signedConfirmation as signed } from "@/lib/engine/confirmation-kpis";
import { formatAmount, formatDate, formatHours, formatPct, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { OperationConfirmation } from "@/lib/types/manufacturing";

const C = labels.confirmations;
const F = C.fields;
const MONTH = TODAY.slice(0, 7);

export default function ConfirmationsList() {
  const status = useData((s) => s.status);
  const confirmations = useData((s) => s.confirmations);
  const orders = useData((s) => s.productionOrders);
  const centers = useData((s) => s.workCenters);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const orderOf = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  const centerName = useMemo(() => new Map(centers.map((c) => [c.id, c.name])), [centers]);
  const opName = (c: OperationConfirmation) => orderOf.get(c.productionOrderId)?.workOrders.find((w) => w.seq === c.workOrderSeq)?.name ?? "";

  const columns = useMemo<Column<OperationConfirmation>[]>(
    () => [
      { id: "number", header: F.number, fixed: true, value: (c) => c.number, cell: (c) => <ConfirmationLink id={c.id} number={c.number} /> },
      { id: "date", header: F.date, value: (c) => c.date, cell: (c) => <span className="tabular-nums">{formatDate(c.date)}</span> },
      { id: "order", header: F.order, groupable: true, value: (c) => orderOf.get(c.productionOrderId)?.number ?? "", cell: (c) => <OrderLink id={c.productionOrderId} number={orderOf.get(c.productionOrderId)?.number ?? ""} /> },
      { id: "operation", header: F.operation, value: (c) => `${c.workOrderSeq} ${opName(c)}`, cell: (c) => <span className="whitespace-nowrap"><span className="font-mono text-xs text-muted-foreground">{c.workOrderSeq}</span> {opName(c)}</span> },
      { id: "center", header: F.center, groupable: true, value: (c) => centerName.get(c.workCenterId) ?? "" },
      { id: "type", header: F.type, groupable: true, value: (c) => C.types[c.type], cell: (c) => <ConfirmationTypeBadge status={c.type} /> },
      { id: "good", header: F.good, align: "end", value: (c) => signed(c, c.goodQty), cell: (c) => <span className="tabular-nums">{formatQty(signed(c, c.goodQty))}</span> },
      { id: "scrap", header: F.scrap, align: "end", value: (c) => signed(c, c.scrapQty), cell: (c) => <span className="tabular-nums">{c.scrapQty ? formatQty(signed(c, c.scrapQty)) : "—"}</span> },
      { id: "laborH", header: F.laborH, align: "end", value: (c) => signed(c, c.laborH), sum: (c) => signed(c, c.laborH), sumFormat: (n) => formatHours(n), cell: (c) => <span className="tabular-nums">{formatHours(signed(c, c.laborH))}</span> },
      { id: "machineH", header: F.machineH, align: "end", value: (c) => signed(c, c.machineH), cell: (c) => <span className="tabular-nums">{formatHours(signed(c, c.machineH))}</span> },
      { id: "labor", header: F.labor, align: "end", value: (c) => signed(c, c.laborAmount), sum: (c) => signed(c, c.laborAmount), sumFormat: (n) => formatAmount(n), cell: (c) => <span className="tabular-nums">{formatAmount(signed(c, c.laborAmount))}</span> },
      { id: "machine", header: F.machine, align: "end", value: (c) => signed(c, c.machineAmount), sum: (c) => signed(c, c.machineAmount), sumFormat: (n) => formatAmount(n), cell: (c) => <span className="tabular-nums">{formatAmount(signed(c, c.machineAmount))}</span> },
      { id: "total", header: F.total, align: "end", value: (c) => signed(c, c.amount), sum: (c) => signed(c, c.amount), sumFormat: (n) => formatAmount(n), cell: (c) => <span className="tabular-nums font-medium">{formatAmount(signed(c, c.amount))}</span> },
      { id: "correction", header: F.correction, value: (c) => (c.isCorrection ? labels.inventory.correctionBadge : c.correctedById ? labels.inventory.correctedBadge : ""), cell: (c) => <CorrectionBadge doc={c} /> },
      { id: "employees", header: C.filters.employee, hidden: true, value: (c) => c.employees.map((e) => lk.employees.get(e.employeeId)?.name ?? "").join("، ") },
      { id: "postedBy", header: F.postedBy, hidden: true, value: (c) => c.postedBy },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lk, orderOf, centerName],
  );

  const tabs: StatusTab<OperationConfirmation>[] = [
    { key: "all", label: C.tabs.all },
    { key: "partial", label: C.tabs.partial, filter: (c) => c.type === "partial" && !c.isCorrection },
    { key: "final", label: C.tabs.final, filter: (c) => c.type === "final" && !c.isCorrection },
    { key: "corrections", label: C.tabs.corrections, filter: (c) => c.isCorrection },
  ];

  const filters: ListFilter<OperationConfirmation>[] = [
    { id: "center", label: C.filters.center, options: (rows) => [...new Set(rows.map((c) => c.workCenterId))].map((v) => ({ value: v, label: centerName.get(v) ?? v })), match: (c, v) => v.includes(c.workCenterId) },
    { id: "order", label: C.filters.order, options: (rows) => [...new Set(rows.map((c) => c.productionOrderId))].map((v) => ({ value: v, label: orderOf.get(v)?.number ?? v })), match: (c, v) => v.includes(c.productionOrderId) },
    { id: "employee", label: C.filters.employee, options: (rows) => [...new Set(rows.flatMap((c) => c.employees.map((e) => e.employeeId)))].map((v) => ({ value: v, label: lk.employees.get(v)?.name ?? v })), match: (c, v) => c.employees.some((e) => v.includes(e.employeeId)) },
    { id: "date", label: C.filters.date, options: [{ value: "today", label: C.filters.today }, { value: "thisMonth", label: labels.productionOrders.dateRanges.thisMonth }, { value: "earlier", label: labels.productionOrders.dateRanges.earlier }], match: (c, v) => (v.includes("today") && c.date === TODAY) || (v.includes("thisMonth") && c.date.startsWith(MONTH)) || (v.includes("earlier") && !c.date.startsWith(MONTH)) },
  ];

  const ready = status === "ready";
  const k = confirmationKpis(confirmations, orders, TODAY);

  return (
    <ListPage
      rows={ready ? confirmations : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(c) => c.id}
      rowHref={(c) => `/manufacturing/confirmations/${c.id}`}
      tabs={tabs}
      filters={filters}
      search={(c) => `${c.number} ${orderOf.get(c.productionOrderId)?.number ?? ""} ${opName(c)} ${c.employees.map((e) => lk.employees.get(e.employeeId)?.name ?? "").join(" ")}`}
      searchPlaceholder={C.searchConfirmations}
      addHref="/manufacturing/confirmations/new"
      addLabel={C.newConfirmation}
      addPerm="Manufacturing.Confirmations.Create"
      defaultSort={{ id: "number", dir: "desc" }}
      rowClassName={(c) => (c.correctedById ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={C.kpi.hoursToday} value={ready ? formatHours(k.hoursToday) : "—"} hint={`${C.kpi.hoursMonth}: ${formatHours(k.hoursMonth)}`} icon={Clock} tone="info" />
          <KPICard label={C.kpi.scrapPct} value={ready ? formatPct(k.scrapPct) : "—"} icon={Percent} tone="warning" />
          <KPICard label={C.kpi.efficiency} value={ready ? formatPct(k.efficiency) : "—"} hint={k.efficiencyByCenter.map((e) => `${centerName.get(e.workCenterId)} ${formatPct(e.efficiency, 0)}`).join(" · ")} icon={Gauge} tone="success" />
          <KPICard label={C.kpi.absorption} value={ready ? formatAmount(k.absorptionMonth) : "—"} icon={Wallet} tone="violet" />
        </KPIGrid>
      }
    />
  );
}
