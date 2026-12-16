/**
 * Reservations (spec-production-orders PO-8, PO-9, RS-1…RS-7) and derived inventory figures.
 * Functions that change reservations mutate the given orders (works on plain arrays and immer drafts).
 * Pure TypeScript, no React.
 */
import type { LineAvailability, OrderComponent, ProductionOrder } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import type { Item } from "@/lib/types/reference";
import { convert, round6 } from "./explode";

const EPS = 1e-9;
export const OPEN_STATUSES = ["released", "in_progress"] as const;
export const isOpen = (o: Pick<ProductionOrder, "status">) => (OPEN_STATUSES as readonly string[]).includes(o.status);
/** Orders whose lines take part in reservation */
const reserving = (o: ProductionOrder) => isOpen(o) && !o.noReservation;

/** Still to be issued, in the line unit (what substitutes covered counts as issued) */
export const needQty = (l: OrderComponent) => Math.max(0, round6(l.plannedQty - l.issuedQty - (l.substitutedQty ?? 0) + l.returnedQty));
/** Still to be reserved, in the line unit */
export const toReserve = (l: OrderComponent) => Math.max(0, round6(needQty(l) - l.reservedQty));

export function onHand(balances: InventoryBalance[], itemId: string, warehouseId: string): number {
  return balances.find((b) => b.itemId === itemId && b.warehouseId === warehouseId)?.onHand ?? 0;
}

/** productionCommitted (base unit) */
export function committed(orders: ProductionOrder[], itemId: string, warehouseId: string, exceptOrderId?: string): number {
  let sum = 0;
  for (const o of orders)
    if (isOpen(o) && o.id !== exceptOrderId)
      for (const l of o.components) if (l.itemId === itemId && l.issueWarehouseId === warehouseId) sum += l.reservedQty * l.stockFactor;
  return round6(sum);
}

/** available = onHand − committed (base unit), never negative */
export function availableQty(balances: InventoryBalance[], orders: ProductionOrder[], itemId: string, warehouseId: string): number {
  return Math.max(0, round6(onHand(balances, itemId, warehouseId) - committed(orders, itemId, warehouseId)));
}

/** productionOrdered (PO-10, base unit): open orders' remaining output into the warehouse */
export function expectedQty(orders: ProductionOrder[], items: Item[], itemId: string, warehouseId: string): number {
  const item = items.find((i) => i.id === itemId);
  let sum = 0;
  for (const o of orders)
    if (isOpen(o) && o.productItemId === itemId && o.receiptWarehouseId === warehouseId)
      sum += convert(item, Math.max(0, o.qty - o.receivedQty), o.uomId, item?.baseUomId ?? o.uomId);
  return round6(sum);
}

/** Reserve one line from what is available now, up to `cap` (line unit). Returns the quantity reserved. */
function reserveLine(balances: InventoryBalance[], orders: ProductionOrder[], l: OrderComponent, cap = Infinity): number {
  const want = Math.min(toReserve(l), cap);
  if (want <= EPS) return 0;
  const avail = availableQty(balances, orders, l.itemId, l.issueWarehouseId) / (l.stockFactor || 1);
  const take = round6(Math.min(want, avail));
  if (take > EPS) l.reservedQty = round6(l.reservedQty + take);
  return take > EPS ? take : 0;
}

/**
 * PO-8: reserve what is available now for every original line of an order (substitutes are not reserved;
 * phantom lines no longer exist after the explosion). `caps` limits a line (release dialog: required − sub-order).
 */
export function reserveOrder(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string, caps: Record<string, number> = {}): void {
  const o = orders.find((x) => x.id === orderId);
  if (!o || !reserving(o)) return;
  for (const l of [...o.components].sort((a, b) => a.seq - b.seq)) if (!l.isUnplanned && !l.substituteForLineId) reserveLine(balances, orders, l, caps[l.id] ?? Infinity);
}

/** RS-1 order: priority → planned start → earliest release. */
function queueOrder(a: ProductionOrder, b: ProductionOrder): number {
  if (a.priority !== b.priority) return a.priority === "urgent" ? -1 : 1;
  if (a.plannedStart !== b.plannedStart) return a.plannedStart < b.plannedStart ? -1 : 1;
  return (a.releasedAt ?? "").localeCompare(b.releasedAt ?? "");
}

export interface ReservationMove {
  orderId: string;
  lineId: string;
  itemId: string;
  qty: number;
}

/**
 * RS-1 / RS-2: hand what is available for an item in a warehouse to the waiting lines.
 * `preferLineId` (the parent line of a sub-order being received) goes first.
 */
export function autoReserve(
  orders: ProductionOrder[],
  balances: InventoryBalance[],
  itemId: string,
  warehouseId: string,
  preferLineId?: string,
  excludeOrderId?: string,
): ReservationMove[] {
  const waiting: { o: ProductionOrder; l: OrderComponent }[] = [];
  for (const o of orders)
    if (reserving(o) && o.id !== excludeOrderId) for (const l of o.components) if (l.itemId === itemId && l.issueWarehouseId === warehouseId && !l.substituteForLineId && toReserve(l) > EPS) waiting.push({ o, l });
  waiting.sort((a, b) => (a.l.id === preferLineId ? -1 : b.l.id === preferLineId ? 1 : queueOrder(a.o, b.o)));
  const moves: ReservationMove[] = [];
  for (const { o, l } of waiting) {
    const qty = reserveLine(balances, orders, l);
    if (qty) moves.push({ orderId: o.id, lineId: l.id, itemId, qty });
  }
  return moves;
}

/** RS-5 (produced / cancelled): release everything the order still holds. */
export function releaseReservations(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string): ReservationMove[] {
  const o = orders.find((x) => x.id === orderId);
  if (!o) return [];
  const keys = new Map<string, [string, string]>();
  for (const l of o.components) {
    if (l.reservedQty > EPS) keys.set(`${l.itemId}|${l.issueWarehouseId}`, [l.itemId, l.issueWarehouseId]);
    l.reservedQty = 0;
  }
  // The released order is about to leave (produced / cancelled) — it does not take the stock back.
  return [...keys.values()].flatMap(([i, w]) => autoReserve(orders, balances, i, w, undefined, orderId));
}

/** RS-6: unreserve → "no reservation"; the freed stock goes straight to the waiting orders. Returns who benefits. */
export function unreserveOrder(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string, by: { user: string; at: string }): ReservationMove[] {
  const o = orders.find((x) => x.id === orderId);
  if (!o) return [];
  o.noReservation = true;
  o.noReservationBy = by;
  return releaseReservations(orders, balances, orderId).filter((m) => m.orderId !== orderId);
}

/** RS-7: reserve again from what is available now and return to automatic reservation. */
export function reserveAgain(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string): void {
  const o = orders.find((x) => x.id === orderId);
  if (!o) return;
  o.noReservation = false;
  o.noReservationBy = null;
  reserveOrder(orders, balances, orderId);
}

/** Who would benefit from an unreserve, without changing anything. */
export function previewUnreserve(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string): ReservationMove[] {
  const copy = structuredClone(orders);
  return unreserveOrder(copy, balances, orderId, { user: "", at: "" });
}

/** PO-9: availability of one line. Shortage covered by unreserved substitutes → "available_substitute". */
export function lineAvailability(l: OrderComponent, orders: ProductionOrder[], balances: InventoryBalance[]): LineAvailability {
  const short = round6(needQty(l) - l.reservedQty);
  if (short <= EPS) return "available";
  let cover = 0;
  for (const s of l.substitutes) cover += availableQty(balances, orders, s.itemId, l.issueWarehouseId) / (s.equivalentQty || 1);
  if (l.substitutes.length && cover + EPS >= short) return "available_substitute";
  return l.reservedQty > EPS || cover > EPS ? "partial" : "unavailable";
}

const RANK: Record<LineAvailability, number> = { available: 0, available_substitute: 1, partial: 2, unavailable: 3 };

export interface OrderAvailability {
  lines: Record<string, LineAvailability>;
  /** Worst line */
  overall: LineAvailability;
  /** By the order's readiness rule — an indicator, it never blocks */
  ready: boolean;
}

export function orderAvailability(o: ProductionOrder, orders: ProductionOrder[], balances: InventoryBalance[]): OrderAvailability {
  const lines: Record<string, LineAvailability> = {};
  for (const l of o.components) lines[l.id] = lineAvailability(l, orders, balances);
  const all = Object.values(lines);
  const overall = all.reduce<LineAvailability>((w, a) => (RANK[a] > RANK[w] ? a : w), "available");
  const firstSeq = o.workOrders.length ? Math.min(...o.workOrders.map((w) => w.seq)) : null;
  const relevant = o.components.filter((l) => o.rules?.readiness !== "first_operation" || l.bomOperationSeq == null || l.bomOperationSeq === firstSeq);
  const ready = relevant.every((l) => RANK[lines[l.id]] <= 1);
  return { lines, overall, ready };
}

/** PO-16: shortage = remaining − reserved − open sub-orders for the line (line unit). */
export function lineShortage(o: ProductionOrder, l: OrderComponent, orders: ProductionOrder[], items: Item[]): number {
  const item = items.find((i) => i.id === l.itemId);
  const subs = orders
    .filter((c) => c.parentOrderId === o.id && c.parentComponentLineId === l.id && isOpen(c))
    .reduce((s, c) => s + convert(item, Math.max(0, c.qty - c.receivedQty), c.uomId, l.uomId), 0);
  return Math.max(0, round6(needQty(l) - l.reservedQty - subs));
}

/**
 * After stock leaves without an issue (a receipt or return corrected), committed may exceed on-hand:
 * take the difference back from the last lines in the RS-1 queue. Returns the reductions.
 */
export function trimReservations(orders: ProductionOrder[], balances: InventoryBalance[], itemId: string, warehouseId: string): ReservationMove[] {
  let excess = round6(committed(orders, itemId, warehouseId) - onHand(balances, itemId, warehouseId));
  if (excess <= EPS) return [];
  const holders: { o: ProductionOrder; l: OrderComponent }[] = [];
  for (const o of orders) if (isOpen(o)) for (const l of o.components) if (l.itemId === itemId && l.issueWarehouseId === warehouseId && l.reservedQty > EPS) holders.push({ o, l });
  holders.sort((a, b) => queueOrder(b.o, a.o));
  const moves: ReservationMove[] = [];
  for (const { o, l } of holders) {
    if (excess <= EPS) break;
    const cut = round6(Math.min(l.reservedQty, excess / (l.stockFactor || 1)));
    l.reservedQty = round6(l.reservedQty - cut);
    excess = round6(excess - cut * (l.stockFactor || 1));
    moves.push({ orderId: o.id, lineId: l.id, itemId, qty: -cut });
  }
  return moves;
}
