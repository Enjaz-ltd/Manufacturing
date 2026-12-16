"use client";

import { PackageCheck, PackagePlus, Undo2, Wallet } from "lucide-react";
import { useMemo } from "react";
import { StatusBadge } from "@/components/common/status-badge";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter, StatusTab } from "@/components/data-table/types";
import { CorrectionBadge, ReceiptKindBadge, ReceiptLink } from "@/components/inventory/stock-badges";
import { OrderLink } from "@/components/manufacturing/order-badges";
import { useCan } from "@/lib/store/session";
import { TODAY } from "@/lib/clock";
import { formatAmount, formatDate, formatInt } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { signedAmount as signed } from "@/lib/store/stock";
import type { GoodsReceipt } from "@/lib/types/inventory";
import { useRouter } from "next/navigation";

const L = labels.inventory;
const F = L.fields;
const MONTH = TODAY.slice(0, 7);

export default function GoodsReceiptsList() {
  const router = useRouter();
  const status = useData((s) => s.status);
  const receipts = useData((s) => s.goodsReceipts);
  const orders = useData((s) => s.productionOrders);
  const load = useData((s) => s.load);
  const lk = useLookups();
  const canOther = useCan("Inventory.OtherReceipt.Create");
  const orderNo = useMemo(() => new Map(orders.map((o) => [o.id, o.number])), [orders]);
  const warehousesOf = (r: GoodsReceipt) => [...new Set(r.lines.map((l) => l.warehouseId))];
  const mainItem = (r: GoodsReceipt) => lk.items.get(r.lines[0]?.itemId ?? "")?.name ?? "—";

  const columns = useMemo<Column<GoodsReceipt>[]>(
    () => [
      { id: "number", header: F.number, fixed: true, value: (r) => r.number, cell: (r) => <ReceiptLink id={r.id} number={r.number} /> },
      { id: "date", header: F.date, value: (r) => r.date, cell: (r) => <span className="tabular-nums">{formatDate(r.date)}</span> },
      { id: "kind", header: F.kind, groupable: true, value: (r) => L.kinds[r.kind], cell: (r) => <ReceiptKindBadge status={r.kind} /> },
      {
        id: "base",
        header: F.base,
        value: (r) => (r.productionOrderId ? orderNo.get(r.productionOrderId) : r.sourceRef),
        cell: (r) => (r.productionOrderId ? <OrderLink id={r.productionOrderId} number={orderNo.get(r.productionOrderId) ?? ""} /> : <span className="text-xs text-muted-foreground">{r.sourceRef ?? "—"}</span>),
      },
      {
        id: "item",
        header: F.item,
        groupable: true,
        value: (r) => mainItem(r),
        cell: (r) => (
          <span className="whitespace-nowrap">
            {mainItem(r)}
            {r.lines.length > 1 && <span className="ms-1 text-xs text-muted-foreground">+{r.lines.length - 1}</span>}
          </span>
        ),
      },
      { id: "warehouse", header: F.warehouse, groupable: true, value: (r) => warehousesOf(r).map((w) => lk.warehouses.get(w)?.code ?? w).join("، "), cell: (r) => <span className="whitespace-nowrap">{warehousesOf(r).map((w) => lk.warehouses.get(w)?.code ?? w).join("، ")}</span> },
      { id: "lines", header: F.lines, align: "end", hidden: true, value: (r) => r.lines.length },
      { id: "amount", header: F.amount, align: "end", value: (r) => signed(r), sum: (r) => signed(r), sumFormat: (n) => formatAmount(n), cell: (r) => <span className="tabular-nums">{formatAmount(signed(r))}</span> },
      { id: "last", header: F.lastShort, value: (r) => (r.isLastReceipt ? 1 : 0), cell: (r) => (r.isLastReceipt ? <StatusBadge label="✓" tone="success" dot={false} /> : null) },
      { id: "correction", header: F.correction, value: (r) => (r.isCorrection ? L.correctionBadge : r.correctedById ? L.correctedBadge : ""), cell: (r) => <CorrectionBadge doc={r} /> },
      { id: "postedBy", header: F.postedBy, hidden: true, value: (r) => r.postedBy },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lk, orderNo],
  );

  const tabs: StatusTab<GoodsReceipt>[] = [
    { key: "all", label: L.tabs.all },
    { key: "production", label: L.tabs.production, filter: (r) => r.kind === "production_receipt" && !r.isCorrection },
    { key: "returns", label: L.tabs.returns, filter: (r) => r.kind === "component_return" && !r.isCorrection },
    { key: "other", label: L.tabs.other, filter: (r) => r.kind === "other_receipt" && !r.isCorrection },
    { key: "corrections", label: L.tabs.corrections, filter: (r) => r.isCorrection },
  ];

  const filters: ListFilter<GoodsReceipt>[] = [
    { id: "order", label: L.filters.order, options: (rows) => [...new Set(rows.flatMap((r) => (r.productionOrderId ? [r.productionOrderId] : [])))].map((v) => ({ value: v, label: orderNo.get(v) ?? v })), match: (r, v) => !!r.productionOrderId && v.includes(r.productionOrderId) },
    { id: "warehouse", label: L.filters.warehouse, options: (rows) => [...new Set(rows.flatMap(warehousesOf))].map((v) => ({ value: v, label: lk.warehouses.get(v)?.name ?? v })), match: (r, v) => warehousesOf(r).some((w) => v.includes(w)) },
    { id: "item", label: L.filters.item, options: (rows) => [...new Set(rows.flatMap((r) => r.lines.map((l) => l.itemId)))].map((v) => ({ value: v, label: lk.items.get(v)?.name ?? v })), match: (r, v) => r.lines.some((l) => v.includes(l.itemId)) },
    { id: "date", label: L.filters.dateRange, options: [{ value: "thisMonth", label: labels.productionOrders.dateRanges.thisMonth }, { value: "earlier", label: labels.productionOrders.dateRanges.earlier }], match: (r, v) => v.includes(r.date.startsWith(MONTH) ? "thisMonth" : "earlier") },
  ];

  const ready = status === "ready";
  const month = receipts.filter((r) => r.date.startsWith(MONTH));
  const value = (kind: GoodsReceipt["kind"]) => month.filter((r) => r.kind === kind).reduce((s, r) => s + signed(r), 0);

  return (
    <ListPage
      rows={ready ? receipts : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/inventory/goods-receipts/${r.id}`}
      tabs={tabs}
      filters={filters}
      search={(r) => `${r.number} ${r.productionOrderId ? orderNo.get(r.productionOrderId) : ""} ${r.sourceRef ?? ""} ${r.lines.map((l) => lk.items.get(l.itemId)?.name ?? "").join(" ")}`}
      searchPlaceholder={L.searchReceipts}
      addHref="/inventory/goods-receipts/new?kind=production"
      addLabel={L.newReceipt}
      addPerm="Inventory.ProductionReceipt.Create"
      actions={[{ label: L.newOther, icon: <PackagePlus className="size-4" />, onClick: () => router.push("/inventory/goods-receipts/new?kind=other"), disabled: !canOther }]}
      defaultSort={{ id: "number", dir: "desc" }}
      rowClassName={(r) => (r.correctedById ? "text-muted-foreground" : undefined)}
      kpis={
        <KPIGrid className="xl:grid-cols-4">
          <KPICard label={L.kpi.receivedMonth} value={ready ? formatAmount(value("production_receipt")) : "—"} icon={Wallet} tone="success" />
          <KPICard label={L.kinds.component_return} value={ready ? formatAmount(value("component_return")) : "—"} hint={labels.productionOrders.dateRanges.thisMonth} icon={Undo2} tone="warning" />
          <KPICard label={L.kinds.other_receipt} value={ready ? formatAmount(value("other_receipt")) : "—"} hint={labels.productionOrders.dateRanges.thisMonth} icon={PackagePlus} tone="neutral" />
          <KPICard label={L.goodsReceipts} value={ready ? formatInt(month.filter((r) => !r.isCorrection).length) : "—"} hint={labels.productionOrders.dateRanges.thisMonth} icon={PackageCheck} tone="info" />
        </KPIGrid>
      }
    />
  );
}
