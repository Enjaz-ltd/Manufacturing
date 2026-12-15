/**
 * Estimated BOM cost (spec-boms §8 "التكلفة التقديرية", same formula as PO-11 without overhead):
 * materials + run/machine time × work-center rates + setup/cleanup once per center − by-product shares.
 * Pure functions, no React.
 */
import type { Bom, WorkCenter } from "@/lib/types/manufacturing";
import type { OverheadWorkOrderBase } from "./overhead";
import { BomCycleError, convert, defaultActiveBom, explodeBom, round6, type BomContext, type ExplodedLine } from "./explode";

export interface CostContext extends BomContext {
  workCenters: WorkCenter[];
  /** "current" mode: cost per base unit of an item in a warehouse (PO-11), null = fall back to the item */
  unitCostOf?: (itemId: string, warehouseId: string | null) => number | null;
}

/**
 * Where a material's unit cost comes from.
 * - "rollup": semi-finished items with a default active manufacture BOM use that BOM's estimate (multi-level).
 * - "current": the item's current inventory cost (what a production order fixes at release, PO-11).
 */
export type MaterialCostMode = "rollup" | "current";
export type CostSource = "rollup" | "current" | "standard" | "none";

export interface MaterialCostLine extends ExplodedLine {
  /** Cost per `uomId` */
  unitCost: number;
  amount: number;
  source: CostSource;
}

export interface OperationCostLine {
  seq: number;
  name: string;
  workCenterId: string;
  workers: number;
  runHours: number;
  machineHours: number;
  labor: number;
  machine: number;
}

export interface SetupCostLine {
  workCenterId: string;
  hours: number;
  workers: number;
  labor: number;
  machine: number;
}

export interface BomCost {
  /** Good quantity the cost is for (in the BOM unit) */
  qty: number;
  plannedQty: number;
  materials: MaterialCostLine[];
  operations: OperationCostLine[];
  setups: SetupCostLine[];
  byProducts: { itemId: string; qty: number; uomId: string; sharePct: number; amount: number }[];
  totals: {
    materials: number;
    labor: number;
    machine: number;
    setupLabor: number;
    setupMachine: number;
    /** labor + setupLabor (the walkthrough's "عمالة") */
    laborAll: number;
    /** machine + setupMachine (the walkthrough's "آلات") */
    machineAll: number;
    gross: number;
    byProducts: number;
    net: number;
  };
  unitCost: number;
  missingCosts: number;
}

const money = (n: number) => Math.round(n * 1e4) / 1e4;

/** Unit cost of an item per base unit, following the chosen mode. */
function itemUnitCost(itemId: string, ctx: CostContext, mode: MaterialCostMode, stack: string[]): { cost: number; source: CostSource } {
  const item = ctx.items.find((i) => i.id === itemId);
  if (!item) return { cost: 0, source: "none" };
  if (mode === "rollup") {
    const bom = defaultActiveBom(ctx.boms, itemId);
    if (bom && bom.type === "manufacture") {
      if (stack.includes(itemId)) throw new BomCycleError([...stack, itemId]);
      const est = estimateBomCost(bom, ctx, { mode, stack: [...stack, itemId] });
      // unitCost is per BOM unit → per base unit
      return { cost: est.unitCost / (convert(item, 1, bom.uomId, item.baseUomId) || 1), source: "rollup" };
    }
  }
  if (item.costMethod === "standard" && item.standardCost != null) return { cost: item.standardCost, source: "standard" };
  if (item.currentCost != null) return { cost: item.currentCost, source: "current" };
  return { cost: 0, source: "none" };
}

/**
 * Estimated cost of a BOM for a good quantity (default: its base quantity).
 * Setup and cleanup are charged once per work center: time × (default workers × labor rate + machine rate).
 */
export function estimateBomCost(
  bom: Bom,
  ctx: CostContext,
  opts: { qty?: number; mode?: MaterialCostMode; stack?: string[] } = {},
): BomCost {
  const qty = opts.qty ?? bom.baseQty;
  const mode = opts.mode ?? "rollup";
  const stack = opts.stack ?? [bom.productItemId];
  const ex = explodeBom(bom, qty, ctx);
  const items = new Map(ctx.items.map((i) => [i.id, i]));
  const centers = new Map(ctx.workCenters.map((w) => [w.id, w]));

  let missingCosts = 0;
  const materials: MaterialCostLine[] = ex.lines.map((l) => {
    const item = items.get(l.itemId);
    const whCost = mode === "current" && ctx.unitCostOf ? ctx.unitCostOf(l.itemId, l.issueWarehouseId) : null;
    const { cost, source } = whCost != null ? { cost: whCost, source: "current" as CostSource } : itemUnitCost(l.itemId, ctx, mode, stack);
    if (source === "none") missingCosts++;
    const perUom = cost * (convert(item, 1, l.uomId, item?.baseUomId ?? l.uomId) || 1);
    return { ...l, unitCost: round6(perUom), source, amount: money(l.qty * perUom) };
  });

  const operations: OperationCostLine[] = [...bom.operations]
    .sort((a, b) => a.seq - b.seq)
    .map((o) => {
      const wc = centers.get(o.workCenterId);
      const workers = o.workers ?? wc?.defaultWorkers ?? 0;
      const runHours = round6((o.runMinutes * ex.factor) / 60);
      const machineHours = o.usesMachine ? round6((o.machineMinutes * ex.factor) / 60) : 0;
      return {
        seq: o.seq,
        name: o.name,
        workCenterId: o.workCenterId,
        workers,
        runHours,
        machineHours,
        labor: money(runHours * workers * (wc?.laborRatePerHour ?? 0)),
        machine: money(machineHours * (wc?.machineRatePerHour ?? 0)),
      };
    });

  const setups: SetupCostLine[] = [...new Set(bom.operations.map((o) => o.workCenterId))].flatMap((id) => {
    const wc = centers.get(id);
    if (!wc) return [];
    const hours = round6((wc.setupMinutes + wc.cleanupMinutes) / 60);
    return [{ workCenterId: id, hours, workers: wc.defaultWorkers, labor: money(hours * wc.defaultWorkers * wc.laborRatePerHour), machine: money(hours * wc.machineRatePerHour) }];
  });

  const sum = (xs: number[]) => money(xs.reduce((a, b) => a + b, 0));
  const t = {
    materials: sum(materials.map((m) => m.amount)),
    labor: sum(operations.map((o) => o.labor)),
    machine: sum(operations.map((o) => o.machine)),
    setupLabor: sum(setups.map((s) => s.labor)),
    setupMachine: sum(setups.map((s) => s.machine)),
  };
  const gross = money(t.materials + t.labor + t.machine + t.setupLabor + t.setupMachine);
  const byProducts = bom.byProducts.map((b) => ({
    itemId: b.itemId,
    qty: round6(b.qty * ex.factor),
    uomId: b.uomId,
    sharePct: b.costSharePct,
    amount: money((gross * b.costSharePct) / 100),
  }));
  const bp = sum(byProducts.map((b) => b.amount));
  const net = money(gross - bp);
  return {
    qty,
    plannedQty: ex.plannedQty,
    materials,
    operations,
    setups,
    byProducts,
    totals: { ...t, laborAll: money(t.labor + t.setupLabor), machineAll: money(t.machine + t.setupMachine), gross, byProducts: bp, net },
    // PO-11: ÷ the good quantity, so planned scrap is carried by good units.
    unitCost: qty ? round6(net / qty) : 0,
    missingCosts,
  };
}

/** Safe variant for lists: null when the BOM cannot be costed (cycle). */
export function tryUnitCost(bom: Bom, ctx: CostContext): number | null {
  try {
    return estimateBomCost(bom, ctx).unitCost;
  } catch {
    return null;
  }
}

/**
 * Per-work-order bases for overhead (OH-6): run + setup/cleanup of each center.
 * Setup and cleanup are charged once per center, on its first operation.
 */
export function overheadBasesOf(cost: BomCost): OverheadWorkOrderBase[] {
  const charged = new Set<string>();
  return cost.operations.map((o) => {
    const setup = charged.has(o.workCenterId) ? undefined : cost.setups.find((s) => s.workCenterId === o.workCenterId);
    charged.add(o.workCenterId);
    return {
      seq: o.seq,
      workCenterId: o.workCenterId,
      laborCost: money(o.labor + (setup?.labor ?? 0)),
      machineCost: money(o.machine + (setup?.machine ?? 0)),
      laborHours: round6(o.runHours * o.workers + (setup ? setup.hours * setup.workers : 0)),
      machineHours: round6(o.machineHours + (setup && setup.machine > 0 ? setup.hours : 0)),
    };
  });
}
