"use client";

import { Ghost, GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import { ReadField, FieldGrid } from "@/components/common/form-field";
import { SimpleTable } from "@/components/common/simple-table";
import { EmptyState } from "@/components/common/states";
import { isOpen, needQty, type OrderAvailability } from "@/lib/engine/reservation";
import { formatAmount, formatHours, formatPct, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { cn } from "@/lib/utils";
import { AvailabilityBadge, OrderLink, OrderStatusBadge, WorkOrderStatusBadge } from "./order-badges";

const L = labels.productionOrders;

function Preview({ children }: { children: ReactNode }) {
  return <div className="border-b bg-warning-soft/60 px-4 py-2 text-xs text-warning">{children}</div>;
}

/** Components with reservation and availability; drafts show the explosion preview. */
export function OrderComponentsTable({ order, availability, preview }: { order: Pick<ProductionOrder, "id" | "components" | "status">; availability?: OrderAvailability; preview?: boolean }) {
  const lk = useLookups();
  const orders = useData((s) => s.productionOrders);
  const C = L.comp;
  const name = (id: string) => lk.items.get(id)?.name ?? id;
  const unit = (id: string) => lk.uoms.get(id)?.name ?? "";
  const lines = order.components;
  const subsFor = (lineId: string) => orders.filter((c) => c.parentOrderId === order.id && c.parentComponentLineId === lineId && isOpen(c));

  return (
    <div>
      {preview && <Preview>{labels.productionOrders.cost.estimate}</Preview>}
      <SimpleTable
        head={[C.item, C.planned, C.reserved, C.issued, C.returned, C.remaining, C.warehouse, C.method, C.operation, C.availability]}
        align={["start", "end", "end", "end", "end", "end", "start", "start", "center", "start"]}
        rows={lines.map((l) => {
          const subs = subsFor(l.id);
          const av = availability?.lines[l.id];
          return [
            <span key="i" className="flex min-w-44 flex-col gap-0.5">
              <span className="font-medium">{name(l.itemId)}</span>
              <span className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span className="font-mono" dir="ltr">{lk.items.get(l.itemId)?.code}</span>
                {l.fromPhantom.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-violet">
                    <Ghost className="size-3" />
                    {C.fromPhantom(l.fromPhantom.join(" › "))}
                  </span>
                )}
                {l.substitutes.length > 0 && <span className="text-info">{C.substitutes}: {l.substitutes.length}</span>}
              </span>
            </span>,
            <span key="p" className="tabular-nums whitespace-nowrap">{formatQty(l.plannedQty)} <span className="text-xs text-muted-foreground">{unit(l.uomId)}</span></span>,
            <span key="r" className="tabular-nums">{preview ? "—" : formatQty(l.reservedQty)}</span>,
            <span key="s" className="tabular-nums">{formatQty(l.issuedQty)}</span>,
            <span key="t" className="tabular-nums">{formatQty(l.returnedQty)}</span>,
            <span key="m" className="tabular-nums">{formatQty(needQty(l))}</span>,
            <span key="w" className="whitespace-nowrap">{lk.warehouses.get(l.issueWarehouseId)?.code ?? "—"}</span>,
            <span key="x" className="whitespace-nowrap">{L.issueMethods[l.issueMethod]}</span>,
            <span key="o" className="tabular-nums">{l.bomOperationSeq ?? "—"}</span>,
            av ? (
              <span key="a" className="flex flex-col items-start gap-0.5">
                <AvailabilityBadge status={av} />
                {subs.map((c) => (
                  <span key={c.id} className="text-[11px] whitespace-nowrap text-muted-foreground">
                    {C.waitingSub("", formatQty(c.qty - c.receivedQty))}
                    <OrderLink id={c.id} number={c.number} />
                  </span>
                ))}
              </span>
            ) : (
              <span key="a" className="text-muted-foreground">—</span>
            ),
          ];
        })}
        expand={(i) =>
          lines[i].substitutes.length ? (
            <div className="space-y-1 px-4 py-2 text-xs">
              <div className="font-medium">{C.substitutes}</div>
              {lines[i].substitutes.map((s) => (
                <div key={s.itemId} className="text-muted-foreground">
                  {C.substituteRow(name(s.itemId), `${formatQty(s.equivalentQty)} ${unit(s.uomId)}`)}
                </div>
              ))}
            </div>
          ) : null
        }
      />
    </div>
  );
}

export function OrderWorkOrdersTable({ order, preview }: { order: Pick<ProductionOrder, "workOrders">; preview?: boolean }) {
  const centers = useData((s) => s.workCenters);
  const W = L.wo;
  return (
    <div>
      {preview && <Preview>{L.cost.estimate}</Preview>}
      <SimpleTable
        head={[W.seq, W.operation, W.center, W.run, W.wait, W.machine, W.setup, W.workers, W.actual, W.status]}
        align={["center", "start", "start", "end", "end", "end", "end", "end", "end", "start"]}
        rows={order.workOrders.map((w) => [
          <span key="q" className="tabular-nums">{w.seq}</span>,
          <span key="n" className="font-medium">{w.name}</span>,
          centers.find((c) => c.id === w.workCenterId)?.name ?? w.workCenterId,
          <span key="r" className="tabular-nums">{formatHours(w.plannedRunH)}</span>,
          <span key="w" className="tabular-nums">{w.plannedWaitH ? formatHours(w.plannedWaitH) : "—"}</span>,
          <span key="m" className="tabular-nums">{w.plannedMachineH ? formatHours(w.plannedMachineH) : "—"}</span>,
          <span key="s" className="tabular-nums">{w.plannedSetupH ? formatHours(w.plannedSetupH) : "—"}</span>,
          <span key="k" className="tabular-nums">{w.workers}</span>,
          <span key="a" className="tabular-nums">{w.actual.good || w.actual.scrap ? `${formatQty(w.actual.good)} / ${formatQty(w.actual.scrap)}` : "—"}</span>,
          preview ? "—" : <WorkOrderStatusBadge key="st" status={w.status} />,
        ])}
      />
    </div>
  );
}

export function OrderByProductsTable({ order }: { order: Pick<ProductionOrder, "byProducts" | "plannedCost"> }) {
  const lk = useLookups();
  if (!order.byProducts.length) return <EmptyState title={labels.common.none} body={null} />;
  return (
    <SimpleTable
      head={[L.comp.item, L.fields.plannedQty, L.fields.received, labels.boms.bp.costSharePct, L.fields.unitCost]}
      align={["start", "end", "end", "end", "end"]}
      rows={order.byProducts.map((b) => {
        const cost = order.plannedCost?.byProducts.find((x) => x.itemId === b.itemId);
        return [
          lk.items.get(b.itemId)?.name ?? b.itemId,
          <span key="q" className="tabular-nums">{formatQty(b.plannedQty)} <span className="text-xs text-muted-foreground">{lk.uoms.get(b.uomId)?.name}</span></span>,
          <span key="r" className="tabular-nums">{formatQty(b.receivedQty)}</span>,
          <span key="p" className="tabular-nums">{formatPct(b.costSharePct)}</span>,
          <span key="c" className="tabular-nums">{cost ? formatUnitCost(cost.unitCost) : "—"}</span>,
        ];
      })}
    />
  );
}

/** Planned cost as in the walkthrough §3.1-7. */
export function OrderCostTab({ order, preview }: { order: Pick<ProductionOrder, "plannedCost" | "workOrders" | "qty" | "uomId">; preview?: boolean }) {
  const lk = useLookups();
  const centers = useData((s) => s.workCenters);
  const c = order.plannedCost;
  const K = L.cost;
  if (!c) return <EmptyState title={K.notFixed} body={null} />;
  const name = (id: string) => lk.items.get(id)?.name ?? id;
  const unit = (id: string) => lk.uoms.get(id)?.name ?? "";
  const rate = (wc: string) => c.plannedRates.find((r) => r.workCenterId === wc);
  const rows: { label: ReactNode; calc: ReactNode; amount: number; strong?: boolean }[] = [];

  for (const m of c.materials) rows.push({ label: name(m.itemId), calc: `${formatQty(m.qty)} ${unit(m.uomId)} × ${formatUnitCost(m.unitCost)}`, amount: m.amount });
  rows.push({ label: K.materials, calc: "", amount: c.totals.materials, strong: true });
  for (const r of c.resources) {
    const wo = order.workOrders.find((w) => w.seq === r.seq);
    const rt = rate(r.workCenterId);
    const op = wo?.name ?? String(r.seq);
    if (wo) {
      rows.push({ label: K.runLabor(op), calc: `${formatHours(wo.plannedRunH)} × ${wo.workers} × ${formatAmount(rt?.laborRatePerHour)}`, amount: r.runLabor });
      if (r.runMachine) rows.push({ label: K.runMachine(op), calc: `${formatHours(wo.plannedMachineH)} × ${formatAmount(rt?.machineRatePerHour)}`, amount: r.runMachine });
    }
    if (r.setupLabor || r.setupMachine) {
      const wc = centers.find((w) => w.id === r.workCenterId);
      rows.push({
        label: K.setup(op),
        calc: `${formatHours(wo?.plannedSetupH)} × (${wc?.defaultWorkers ?? 0} × ${formatAmount(rt?.laborRatePerHour)} + ${formatAmount(rt?.machineRatePerHour)}) — عمالة ${formatAmount(r.setupLabor)}، آلة ${formatAmount(r.setupMachine)}`,
        amount: r.setupLabor + r.setupMachine,
      });
    }
  }
  rows.push({ label: K.laborMachine(formatAmount(c.totals.labor), formatAmount(c.totals.machine)), calc: "", amount: c.totals.labor + c.totals.machine, strong: true });
  for (const o of c.overheadLines)
    rows.push({
      label: K.overhead(o.name),
      calc: o.basis === "material_cost" || o.basis === "labor_cost" || o.basis === "machine_cost" ? `${formatPct(o.rate)} × ${formatAmount(o.baseAmount)}` : `${labels.overheadRates.bases[o.basis]} ${formatQty(o.baseAmount)} × ${formatAmount(o.rate)}`,
      amount: o.amount,
    });
  rows.push({ label: K.total, calc: "", amount: c.totals.total, strong: true });
  for (const b of c.byProducts) rows.push({ label: K.byProduct(name(b.itemId)), calc: `${formatPct(b.sharePct)} × ${formatAmount(c.totals.total)} ← ${formatUnitCost(b.unitCost)} / ${unit(b.uomId)}`, amount: -b.amount });
  if (c.byProducts.length) rows.push({ label: K.net, calc: "", amount: c.totals.net, strong: true });

  return (
    <div>
      {preview && <Preview>{K.estimate}</Preview>}
      <SimpleTable
        head={[K.element, K.calc, K.amount]}
        align={["start", "start", "end"]}
        rowClassName={(i) => (rows[i].strong ? "bg-muted/50 font-semibold" : undefined)}
        rows={rows.map((r) => [r.label, <span key="c" className="text-xs text-muted-foreground tabular-nums">{r.calc}</span>, <span key="a" className="tabular-nums">{formatAmount(r.amount)}</span>])}
        foot={[K.unit, <span key="c" className="text-xs text-muted-foreground">{K.unitCalc(formatAmount(c.totals.net), formatQty(order.qty))}</span>, <span key="u" className="tabular-nums">{formatUnitCost(c.unitCost)}</span>]}
      />
      <p className="px-4 py-3 text-xs text-muted-foreground">{K.noPosting}</p>
    </div>
  );
}

export function OrderRulesView({ order }: { order: Pick<ProductionOrder, "rules"> }) {
  const r = order.rules;
  const R = L.rules;
  if (!r) return <EmptyState title={L.cost.notFixed} body={null} />;
  return (
    <div className="space-y-3 p-4">
      <FieldGrid>
        <ReadField label={R.consumptionPolicy}>{labels.boms.policies[r.consumptionPolicy]}</ReadField>
        <ReadField label={R.issueTolerancePct}>{r.consumptionPolicy === "strict" ? formatPct(r.issueTolerancePct) : "—"}</ReadField>
        <ReadField label={R.overproductionPct}>{formatPct(r.overproductionPct)}</ReadField>
        <ReadField label={R.readiness}>{labels.boms.readiness[r.readiness]}</ReadField>
        <ReadField label={R.productScrapPct}>{formatPct(r.productScrapPct)}</ReadField>
      </FieldGrid>
      <p className="text-xs text-muted-foreground">{R.fixedNote}</p>
    </div>
  );
}

/** Sub-orders of an order, recursively, with their statuses. */
export function SubOrdersTree({ orderId }: { orderId: string }) {
  const orders = useData((s) => s.productionOrders);
  const lk = useLookups();
  const rows: { o: ProductionOrder; depth: number }[] = [];
  const walk = (id: string, depth: number) => {
    for (const c of orders.filter((x) => x.parentOrderId === id)) {
      rows.push({ o: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(orderId, 0);
  if (!rows.length) return <EmptyState icon={GitBranch} title={L.sub.empty} body={null} />;
  return (
    <SimpleTable
      head={[L.fields.number, L.fields.product, L.fields.qty, L.fields.received, L.fields.plannedEnd, L.fields.status]}
      align={["start", "start", "end", "end", "start", "start"]}
      rows={rows.map(({ o, depth }) => [
        <span key="n" className={cn("inline-flex items-center gap-1")} style={{ paddingInlineStart: depth * 16 }}>
          <GitBranch className="size-3 text-muted-foreground" />
          <OrderLink id={o.id} number={o.number} />
        </span>,
        lk.items.get(o.productItemId)?.name ?? o.productItemId,
        <span key="q" className="tabular-nums">{formatQty(o.qty)} <span className="text-xs text-muted-foreground">{lk.uoms.get(o.uomId)?.name}</span></span>,
        <span key="r" className="tabular-nums">{formatQty(o.receivedQty)}</span>,
        <span key="e" className="tabular-nums">{o.plannedEnd}</span>,
        <OrderStatusBadge key="s" status={o.status} />,
      ])}
    />
  );
}

