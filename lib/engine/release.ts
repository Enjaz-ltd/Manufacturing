/**
 * Release of a production order (spec-production-orders PO-1…PO-12, walkthrough §3.1):
 * explosion → order lines → sub-orders for semi-finished lines → work orders → reservation → planned cost.
 * `releaseOrder` mutates the given orders array (plain or immer draft). Pure TypeScript, no React.
 */
import type { Bom, ManufacturingSettings, OrderComponent, ProductionOrder, WorkOrder } from "@/lib/types/manufacturing";
import { convert, defaultActiveBom, explodeBom, roundUp, round6 } from "./explode";
import { plannedCost, type PlannedCostContext } from "./planned-cost";
import { availableQty, reserveOrder } from "./reservation";

export interface ReleaseContext extends Omit<PlannedCostContext, "defaultIssueWarehouseId"> {
  settings: ManufacturingSettings;
}

export interface ReleaseMeta {
  /** Release date (YYYY-MM-DD) and timestamp */
  date: string;
  at: string;
  by: string;
  newId: () => string;
  nextNumber: () => string;
}

export const RELEASE_MSG = {
  notDraft: "يُطلق الأمر في حالة المسودة فقط",
  bomInactive: "قائمة المواد غير نشطة",
  phantom: "لا يُطلق أمر لمنتج Phantom",
  qty: "الكمية يجب أن تكون أكبر من صفر",
  centerInactive: (name: string) => `مركز العمل "${name}" غير نشط`,
  dates: "النهاية المخططة قبل البداية",
} as const;

/** PO-17 and basic checks; the first blocker or null. */
export function releaseBlocker(order: ProductionOrder, ctx: ReleaseContext): string | null {
  if (order.status !== "draft") return RELEASE_MSG.notDraft;
  const bom = ctx.boms.find((b) => b.id === order.bomId);
  if (!bom || bom.status !== "active") return RELEASE_MSG.bomInactive;
  if (bom.type === "phantom") return RELEASE_MSG.phantom;
  if (!(order.qty > 0)) return RELEASE_MSG.qty;
  if (order.plannedEnd < order.plannedStart) return RELEASE_MSG.dates;
  for (const op of bom.operations) {
    const wc = ctx.workCenters.find((w) => w.id === op.workCenterId);
    if (!wc || !wc.isActive) return RELEASE_MSG.centerInactive(wc?.name ?? op.workCenterId);
  }
  return null;
}

/** Order quantity in the BOM unit (PO-1). */
export function qtyInBomUom(order: Pick<ProductionOrder, "qty" | "uomId">, bom: Bom, ctx: Pick<ReleaseContext, "items">): number {
  const product = ctx.items.find((i) => i.id === bom.productItemId);
  return round6(convert(product, order.qty, order.uomId, bom.uomId));
}

export type Snapshot = Pick<ProductionOrder, "rules" | "components" | "workOrders" | "byProducts" | "plannedCost" | "plannedProductionQty">;

/** Everything fixed at release, without reservation. */
export function buildSnapshot(order: ProductionOrder, bom: Bom, ctx: ReleaseContext): Snapshot {
  const qty = qtyInBomUom(order, bom, ctx);
  const ex = explodeBom(bom, qty, ctx);
  const items = new Map(ctx.items.map((i) => [i.id, i]));
  const defaultWh = ctx.settings.defaultIssueWarehouseId;

  const components: OrderComponent[] = ex.lines.map((l, i) => {
    const item = items.get(l.itemId);
    return {
      id: `${order.id}-c${i + 1}`,
      bomComponentId: l.componentId,
      seq: (i + 1) * 10,
      itemId: l.itemId,
      uomId: l.uomId,
      stockFactor: round6(convert(item, 1, l.uomId, item?.baseUomId ?? l.uomId)) || 1,
      plannedQty: l.qty,
      reservedQty: 0,
      issuedQty: 0,
      returnedQty: 0,
      issueWarehouseId: l.issueWarehouseId ?? defaultWh,
      issueMethod: l.issueMethod,
      bomOperationSeq: l.bomOperationSeq,
      substitutes: l.substitutes,
      substitutionStrategy: l.substitutionStrategy,
      pinnedBatchId: null,
      fromPhantom: l.fromPhantom,
      isUnplanned: false,
      substituteForLineId: null,
      substitutedQty: 0,
    };
  });

  // PO-7: times × factor; waiting fixed; setup/cleanup on the first work order of each center.
  const seen = new Set<string>();
  const workOrders: WorkOrder[] = [...bom.operations]
    .sort((a, b) => a.seq - b.seq)
    .map((o, i) => {
      const wc = ctx.workCenters.find((w) => w.id === o.workCenterId);
      const first = !seen.has(o.workCenterId);
      seen.add(o.workCenterId);
      return {
        seq: o.seq,
        operationId: o.operationId,
        name: o.name,
        workCenterId: o.workCenterId,
        plannedRunH: round6((o.runMinutes * ex.factor) / 60),
        plannedWaitH: round6(o.waitMinutes / 60),
        plannedMachineH: o.usesMachine ? round6((o.machineMinutes * ex.factor) / 60) : 0,
        plannedSetupH: first && wc ? round6((wc.setupMinutes + wc.cleanupMinutes) / 60) : 0,
        workers: o.workers ?? wc?.defaultWorkers ?? 0,
        qualityFormId: o.qualityFormId,
        status: i === 0 ? "ready" : "waiting",
        actual: { good: 0, scrap: 0, runH: 0, machineH: 0, setupH: 0, cleanupH: 0 },
      };
    });

  const cost = plannedCost(bom, qty, { ...ctx, defaultIssueWarehouseId: defaultWh }, components.map((c) => c.id));
  return {
    rules: {
      consumptionPolicy: bom.consumptionPolicy,
      issueTolerancePct: bom.issueTolerancePct,
      overproductionPct: bom.overproductionPct,
      readiness: bom.readiness,
      productScrapPct: bom.productScrapPct,
    },
    components,
    workOrders,
    byProducts: cost.byProducts.map((b) => ({ itemId: b.itemId, uomId: b.uomId, plannedQty: b.qty, receivedQty: 0, costSharePct: b.sharePct })),
    plannedCost: cost,
    plannedProductionQty: ex.plannedQty,
  };
}

/** PO-5: a semi-finished line of the release dialog. Quantities in the line unit. */
export interface SemiLine {
  lineId: string;
  itemId: string;
  uomId: string;
  bomId: string;
  required: number;
  /** Unreserved stock in the issue warehouse */
  available: number;
  /** Suggested sub-order = required − available (0…required) */
  suggested: number;
  precision: number;
}

export function semiLines(snapshot: Snapshot, orders: ProductionOrder[], ctx: ReleaseContext): SemiLine[] {
  return snapshot.components.flatMap((l) => {
    const bom = defaultActiveBom(ctx.boms, l.itemId);
    if (!bom || bom.type !== "manufacture") return [];
    const available = round6(availableQty(ctx.balances, orders, l.itemId, l.issueWarehouseId) / l.stockFactor);
    const precision = ctx.uoms.find((u) => u.id === l.uomId)?.roundingPrecision ?? 0;
    const suggested = roundUp(Math.max(0, l.plannedQty - available), precision);
    return [{ lineId: l.id, itemId: l.itemId, uomId: l.uomId, bomId: bom.id, required: l.plannedQty, available, suggested: Math.min(suggested, l.plannedQty), precision }];
  });
}

/**
 * Releases a draft order in `orders`. `subQtys` (line id → sub-order quantity, 0…required) comes from the
 * release dialog; missing lines take the suggestion. Sub-orders are created released and released recursively
 * with their own suggestions (PO-6). Returns the ids of the created sub-orders (all levels).
 */
export function releaseOrder(orders: ProductionOrder[], orderId: string, ctx: ReleaseContext, meta: ReleaseMeta, subQtys: Record<string, number> = {}): string[] {
  const order = orders.find((o) => o.id === orderId);
  if (!order) return [];
  const blocker = releaseBlocker(order, ctx);
  if (blocker) throw new Error(blocker);
  const bom = ctx.boms.find((b) => b.id === order.bomId)!;
  const snap = buildSnapshot(order, bom, ctx);
  const semis = semiLines(snap, orders, ctx);

  Object.assign(order, snap, { status: "released", releasedAt: meta.at, releasedBy: meta.by, updatedAt: meta.at });

  // PO-8: reserve the available stock; for semi-finished lines only "required − sub-order" comes from stock.
  const caps: Record<string, number> = {};
  const chosen: Record<string, number> = {};
  for (const s of semis) {
    const q = Math.min(s.required, Math.max(0, roundUp(subQtys[s.lineId] ?? s.suggested, s.precision)));
    chosen[s.lineId] = q;
    caps[s.lineId] = round6(s.required - q);
  }
  reserveOrder(orders, ctx.balances, order.id, caps);

  // PO-6: sub-orders, released straight away (recursive).
  const created: string[] = [];
  for (const s of semis) if (chosen[s.lineId]) created.push(...createSubOrder(orders, order.id, s.lineId, chosen[s.lineId], ctx, meta));
  return created;
}

/**
 * PO-6 / PO-16: a released sub-order for a semi-finished line of `parentId` (receipt = the line's issue
 * warehouse, end ≤ the parent's start, the parent's priority), released recursively.
 * Returns the ids of the sub-order and of its own sub-orders.
 */
export function createSubOrder(orders: ProductionOrder[], parentId: string, lineId: string, qty: number, ctx: ReleaseContext, meta: ReleaseMeta): string[] {
  const order = orders.find((o) => o.id === parentId)!;
  const line = order.components.find((l) => l.id === lineId)!;
  const childBom = defaultActiveBom(ctx.boms, line.itemId);
  if (!childBom || childBom.type !== "manufacture") throw new Error(RELEASE_MSG.bomInactive);
  const precision = ctx.uoms.find((u) => u.id === line.uomId)?.roundingPrecision ?? 0;
  const id = meta.newId();
  // End ≤ the parent's start, but never before the release date (a parent whose start has passed).
  const start = meta.date;
  const end = order.plannedStart < meta.date ? meta.date : order.plannedStart;
  const child: ProductionOrder = {
    ...emptyOrder(id, meta.nextNumber(), order.organizationId, meta),
    date: meta.date,
    productItemId: line.itemId,
    bomId: childBom.id,
    qty: roundUp(qty, precision),
    uomId: line.uomId,
    plannedStart: start,
    plannedEnd: end,
    priority: order.priority,
    receiptWarehouseId: line.issueWarehouseId,
    source: "parent_order",
    parentOrderId: order.id,
    parentComponentLineId: line.id,
  };
  orders.push(child);
  return [id, ...releaseOrder(orders, id, ctx, meta)];
}

export function emptyOrder(id: string, number: string, organizationId: string, meta: Pick<ReleaseMeta, "date" | "at" | "by">): ProductionOrder {
  return {
    id,
    number,
    date: meta.date,
    organizationId,
    productItemId: "",
    bomId: "",
    qty: 0,
    uomId: "",
    plannedStart: meta.date,
    plannedEnd: meta.date,
    priority: "normal",
    receiptWarehouseId: "",
    source: "manual",
    salesOrderRef: null,
    parentOrderId: null,
    parentComponentLineId: null,
    status: "draft",
    noReservation: false,
    noReservationBy: null,
    notes: "",
    rules: null,
    components: [],
    workOrders: [],
    byProducts: [],
    plannedCost: null,
    plannedProductionQty: 0,
    receivedQty: 0,
    scrapQty: 0,
    releasedAt: null,
    releasedBy: null,
    producedAt: null,
    closedAt: null,
    cancelledAt: null,
    createdAt: meta.at,
    createdBy: meta.by,
    updatedAt: meta.at,
  };
}

/** Receipt warehouse priority (ST-2): BOM header → order → settings. */
export function receiptWarehouseFor(bom: Bom | undefined, settings: ManufacturingSettings): string {
  return bom?.receiptWarehouseId ?? settings.defaultReceiptWarehouseId;
}

/** Simulates a release on copies: the parent after release, the sub-orders, nothing changed. */
export function simulateRelease(orders: ProductionOrder[], orderId: string, ctx: ReleaseContext, meta: ReleaseMeta, subQtys: Record<string, number> = {}) {
  const copy = structuredClone(orders);
  const created = releaseOrder(copy, orderId, ctx, meta, subQtys);
  return { order: copy.find((o) => o.id === orderId)!, subOrders: created.map((id) => copy.find((o) => o.id === id)!), orders: copy };
}
