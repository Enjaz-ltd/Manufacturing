/**
 * Planned cost of a production order (PO-11), fixed at release:
 * materials at the cost in their issue warehouse + labor/machine at the current center rates
 * (setup and cleanup once per center) + planned overhead − by-product shares, ÷ the good order quantity.
 * Pure TypeScript, no React.
 */
import type { Bom, OverheadRate, PlannedCost } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import { estimateBomCost, overheadBasesOf, type CostContext } from "./bom-cost";
import { computeOverhead } from "./overhead";

export interface PlannedCostContext extends CostContext {
  rates: OverheadRate[];
  balances: InventoryBalance[];
  defaultIssueWarehouseId: string;
  organizationId: string;
}

const money = (n: number) => Math.round(n * 100) / 100;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Cost per base unit of an item in a warehouse: the warehouse balance, else the item's current cost. */
export function warehouseUnitCost(ctx: Pick<PlannedCostContext, "balances" | "defaultIssueWarehouseId">, itemId: string, warehouseId: string | null): number | null {
  const wh = warehouseId ?? ctx.defaultIssueWarehouseId;
  const b = ctx.balances.find((x) => x.itemId === itemId && x.warehouseId === wh);
  return b && b.onHand > 0 ? b.avgCost : null;
}

/**
 * `qty` is the good order quantity in the BOM unit. `lineIds` maps the explosion lines (same order) to order lines.
 */
export function plannedCost(bom: Bom, qty: number, ctx: PlannedCostContext, lineIds: string[]): PlannedCost {
  const est = estimateBomCost(bom, { ...ctx, unitCostOf: (i, w) => warehouseUnitCost(ctx, i, w) }, { qty, mode: "current" });
  const product = ctx.items.find((i) => i.id === bom.productItemId);
  const overhead = computeOverhead(ctx.rates, {
    organizationId: ctx.organizationId,
    product,
    workOrders: overheadBasesOf(est),
    materialCost: est.totals.materials,
    producedQty: qty,
  });

  const charged = new Set<string>();
  const resources = est.operations.map((o) => {
    const setup = charged.has(o.workCenterId) ? undefined : est.setups.find((s) => s.workCenterId === o.workCenterId);
    charged.add(o.workCenterId);
    return { seq: o.seq, workCenterId: o.workCenterId, runLabor: money(o.labor), runMachine: money(o.machine), setupLabor: money(setup?.labor ?? 0), setupMachine: money(setup?.machine ?? 0) };
  });

  const sum = (xs: number[]) => money(xs.reduce((a, b) => a + b, 0));
  const materials = sum(est.materials.map((m) => m.amount));
  const labor = sum(resources.map((r) => r.runLabor + r.setupLabor));
  const machine = sum(resources.map((r) => r.runMachine + r.setupMachine));
  const ovh = sum(overhead.map((l) => l.amount));
  const total = money(materials + labor + machine + ovh);
  // By-product shares are taken from the full planned cost (walkthrough §3.2: peel 10% × 1,200).
  const byProducts = est.byProducts.map((b) => {
    const amount = money((total * b.sharePct) / 100);
    return { itemId: b.itemId, qty: b.qty, uomId: b.uomId, sharePct: b.sharePct, amount, unitCost: b.qty ? r6(amount / b.qty) : 0 };
  });
  const bp = sum(byProducts.map((b) => b.amount));
  const net = money(total - bp);
  const centers = [...new Set(est.operations.map((o) => o.workCenterId))];

  return {
    materials: est.materials.map((m, i) => ({ lineId: lineIds[i], itemId: m.itemId, qty: m.qty, uomId: m.uomId, unitCost: m.unitCost, amount: money(m.amount) })),
    resources,
    overheadLines: overhead.map((l) => ({ rateId: l.rateId, code: l.code, name: l.name, basis: l.basis, rate: l.rate, absorptionAccount: l.absorptionAccount, costCenterId: l.costCenterId, baseAmount: l.baseAmount, amount: l.amount })),
    byProducts,
    totals: { materials, labor, machine, overhead: ovh, total, byProducts: bp, net },
    unitCost: qty ? r6(net / qty) : 0,
    plannedRates: centers.map((id) => {
      const wc = ctx.workCenters.find((w) => w.id === id);
      return { workCenterId: id, laborRatePerHour: wc?.laborRatePerHour ?? 0, machineRatePerHour: wc?.machineRatePerHour ?? 0 };
    }),
  };
}
