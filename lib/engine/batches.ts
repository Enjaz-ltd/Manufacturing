/**
 * Batch selection for issues (spec-inventory GI-5, GI-6). Pure TypeScript, no React.
 * Batches are not reserved at release; only a batch pinned on an order line is held for that line.
 */
import type { Batch, BatchUse } from "@/lib/types/inventory";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import type { Item } from "@/lib/types/reference";
import { round6 } from "./explode";
import { isOpen } from "./reservation";

const EPS = 1e-9;

export const isExpired = (b: Batch, date: string) => !!b.expiryDate && b.expiryDate < date;

/** Pinned-batch reservations of other open orders (base unit). */
export function pinnedCommitted(orders: ProductionOrder[], batchId: string, exceptOrderId?: string): number {
  let sum = 0;
  for (const o of orders)
    if (isOpen(o) && o.id !== exceptOrderId) for (const l of o.components) if (l.pinnedBatchId === batchId) sum += l.reservedQty * l.stockFactor;
  return round6(sum);
}

/** What one order may take from a batch: its quantity less other orders' pins; 0 if expired or locked. */
export function batchAvailable(b: Batch, orders: ProductionOrder[], date: string, orderId?: string): number {
  if (b.status !== "available" || isExpired(b, date)) return 0;
  return Math.max(0, round6(b.qty - pinnedCommitted(orders, b.id, orderId)));
}

/** Candidate batches in issue order: FEFO for items with expiry, otherwise FIFO. A pinned batch is the only candidate. */
export function candidateBatches(batches: Batch[], item: Item, warehouseId: string, pinnedBatchId?: string | null): Batch[] {
  const list = batches.filter((b) => b.itemId === item.id && b.warehouseId === warehouseId && b.qty > EPS && (!pinnedBatchId || b.id === pinnedBatchId));
  return list.sort((a, b) => {
    if (item.hasExpiry && a.expiryDate !== b.expiryDate) return (a.expiryDate ?? "9999") < (b.expiryDate ?? "9999") ? -1 : 1;
    return a.receivedAt === b.receivedAt ? a.code.localeCompare(b.code) : a.receivedAt < b.receivedAt ? -1 : 1;
  });
}

export interface BatchPick {
  uses: BatchUse[];
  /** Base quantity that could not be covered */
  short: number;
}

/** GI-5: suggest batches for `qty` (base unit). */
export function pickBatches(
  batches: Batch[],
  orders: ProductionOrder[],
  item: Item,
  warehouseId: string,
  qty: number,
  opts: { date: string; orderId?: string; pinnedBatchId?: string | null },
): BatchPick {
  let left = round6(qty);
  const uses: BatchUse[] = [];
  for (const b of candidateBatches(batches, item, warehouseId, opts.pinnedBatchId)) {
    if (left <= EPS) break;
    const take = round6(Math.min(left, batchAvailable(b, orders, opts.date, opts.orderId)));
    if (take <= EPS) continue;
    uses.push({ batchId: b.id, qty: take });
    left = round6(left - take);
  }
  return { uses, short: Math.max(0, left) };
}

export const BATCH_MSG = {
  incomplete: (need: number, got: number) => `الدفعات غير مكتملة: المطلوب ${need} والمحدد ${got}`,
  notAvailable: (code: string) => `الدفعة ${code} غير متاحة بهذه الكمية (منتهية أو مقفلة أو محجوزة لأمر آخر)`,
  pinned: (code: string) => `السطر مثبت على الدفعة ${code}: يُصرف منها فقط`,
} as const;

/** GI-5 / GI-6: a manual batch selection must be complete, within what is available and respect the pin. */
export function validateBatchUses(
  uses: BatchUse[],
  batches: Batch[],
  orders: ProductionOrder[],
  stockQty: number,
  opts: { date: string; orderId?: string; pinnedBatchId?: string | null },
): string | null {
  const total = round6(uses.reduce((s, u) => s + u.qty, 0));
  if (Math.abs(total - stockQty) > 1e-6) return BATCH_MSG.incomplete(round6(stockQty), total);
  for (const u of uses) {
    const b = batches.find((x) => x.id === u.batchId);
    if (!b) return BATCH_MSG.notAvailable(u.batchId);
    if (opts.pinnedBatchId && b.id !== opts.pinnedBatchId) return BATCH_MSG.pinned(batches.find((x) => x.id === opts.pinnedBatchId)?.code ?? "");
    if (u.qty > batchAvailable(b, orders, opts.date, opts.orderId) + 1e-6) return BATCH_MSG.notAvailable(b.code);
  }
  return null;
}
