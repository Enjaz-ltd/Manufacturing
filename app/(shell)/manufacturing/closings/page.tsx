"use client";

import { Hourglass, Scale, Trash, Wallet } from "lucide-react";
import { useMemo } from "react";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { ClosingLink, ClosingStatusBadge, closingState, VarianceAmount } from "@/components/manufacturing/closing-parts";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { TODAY } from "@/lib/clock";
import { netVariance, signedClosing } from "@/lib/engine/closing";
import { closingKpis } from "@/lib/engine/closing-kpis";
import { formatAmount, formatDate } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useClosingWorld } from "@/lib/store/stock";
import type { ProductionOrderClosing } from "@/lib/types/manufacturing";

const K = labels.closings;
const F = K.fields;

export default function ClosingsList() {
  const status = useData((s) => s.status);
  const settings = useData((s) => s.settings);
  const load = useData((s) => s.load);
  const world = useClosingWorld();
  const lk = useLookups();
  const orderOf = useMemo(() => new Map(world.orders.map((o) => [o.id, o])), [world.orders]);
  const s = (c: ProductionOrderClosing, n: number) => signedClosing(c) * n;

  const columns = useMemo<Column<ProductionOrderClosing>[]>(
    () => [
      { id: "number", header: F.number, fixed: true, value: (c) => c.number, cell: (c) => <ClosingLink id={c.id} number={c.number} /> },
      { id: "date", header: F.date, value: (c) => c.date, cell: (c) => <span className="tabular-nums">{formatDate(c.date)}</span> },
      { id: "order", header: F.order, value: (c) => orderOf.get(c.productionOrderId)?.number ?? "", cell: (c) => <OrderLink id={c.productionOrderId} number={orderOf.get(c.productionOrderId)?.number ?? ""} /> },
      { id: "product", header: F.product, groupable: true, value: (c) => lk.items.get(c.productItemId)?.name ?? "" },
      { id: "method", header: F.method, groupable: true, value: (c) => K.methods[c.costMethod] },
      { id: "overhead", header: F.actualOverhead, align: "end", value: (c) => s(c, c.actualOverhead), sum: (c) => s(c, c.actualOverhead), sumFormat: formatAmount, cell: (c) => <span className="tabular-nums">{formatAmount(s(c, c.actualOverhead))}</span> },
      { id: "difference", header: F.difference, align: "end", value: (c) => s(c, c.wipBeforeClose), sum: (c) => s(c, c.wipBeforeClose), sumFormat: formatAmount, cell: (c) => <VarianceAmount value={s(c, c.wipBeforeClose)} /> },
      { id: "scrap", header: F.scrap, align: "end", value: (c) => s(c, c.settlement.scrap), sum: (c) => s(c, c.settlement.scrap), sumFormat: formatAmount, cell: (c) => <span className="tabular-nums">{c.settlement.scrap ? formatAmount(s(c, c.settlement.scrap)) : "—"}</span> },
      { id: "net", header: F.netVariance, align: "end", value: (c) => s(c, netVariance(c)), sum: (c) => s(c, netVariance(c)), sumFormat: formatAmount, cell: (c) => <VarianceAmount value={s(c, netVariance(c))} /> },
      { id: "status", header: F.status, groupable: true, value: (c) => K.statuses[closingState(c)], cell: (c) => <ClosingStatusBadge status={closingState(c)} /> },
      { id: "postedBy", header: F.postedBy, hidden: true, value: (c) => c.postedBy },
    ],
    [lk, orderOf],
  );

  const tabs: StatusTab<ProductionOrderClosing>[] = [
    { key: "all", label: K.tabs.all },
    { key: "posted", label: K.tabs.posted, filter: (c) => closingState(c) === "posted" },
    { key: "corrected", label: K.tabs.corrected, filter: (c) => closingState(c) !== "posted" },
  ];

  const filters: ListFilter<ProductionOrderClosing>[] = [
    { id: "method", label: F.method, options: (rows) => [...new Set(rows.map((c) => c.costMethod))].map((v) => ({ value: v, label: K.methods[v] })), match: (c, v) => v.includes(c.costMethod) },
    { id: "product", label: F.product, options: (rows) => [...new Set(rows.map((c) => c.productItemId))].map((v) => ({ value: v, label: lk.items.get(v)?.name ?? v })), match: (c, v) => v.includes(c.productItemId) },
  ];

  const ready = status === "ready" && !!settings;
  const k = ready ? closingKpis(world, settings!, TODAY) : null;

  return (
    <ListPage
      rows={ready ? world.closings : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(c) => c.id}
      rowHref={(c) => `/manufacturing/closings/${c.id}`}
      tabs={tabs}
      filters={filters}
      search={(c) => `${c.number} ${orderOf.get(c.productionOrderId)?.number ?? ""} ${lk.items.get(c.productItemId)?.name ?? ""}`}
      searchPlaceholder={K.search}
      defaultSort={{ id: "number", dir: "desc" }}
      rowClassName={(c) => (c.correctedById ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={K.kpi.awaiting} value={k ? String(k.awaiting) : "—"} hint={k?.oldest ? K.kpi.oldest(k.oldest.number, formatDate(k.oldest.producedAt)) : K.kpi.none} icon={Hourglass} tone="warning" />
          <KPICard label={K.kpi.netMonth} value={k ? formatAmount(k.netMonth) : "—"} hint={k ? (k.netMonth > 0 ? K.kpi.unfavorable : k.netMonth < 0 ? K.kpi.favorable : undefined) : undefined} icon={Scale} tone={k && k.netMonth > 0 ? "danger" : "success"} />
          <KPICard label={K.kpi.scrapMonth} value={k ? formatAmount(k.scrapMonth) : "—"} icon={Trash} tone="danger" />
          <KPICard label={K.kpi.openWip} value={k ? formatAmount(k.openWip) : "—"} hint={K.kpi.openWipHint} icon={Wallet} tone="violet" />
        </KPIGrid>
      }
    />
  );
}
