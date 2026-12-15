/**
 * Production order rules outside release: draft validation (PO-13, PO-17), cancellation (PO-14, PO-15).
 * Pure TypeScript, no React; `cancelOrder` mutates the given orders.
 */
import type { Bom, OrderPriority, OrderSource, ProductionOrder } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import type { Item, Warehouse } from "@/lib/types/reference";
import { isOpen, releaseReservations } from "./reservation";

export const ORDER_MSG = {
  required: "هذا الحقل إلزامي",
  qtyPositive: "الكمية يجب أن تكون أكبر من صفر",
  phantom: "منتج Phantom لا يُختار منتجاً للأمر",
  noBom: "لا توجد قائمة مواد تصنيع نشطة لهذا المنتج",
  bomInactive: "قائمة المواد غير نشطة أو ليست لهذا المنتج",
  dates: "النهاية المخططة قبل البداية",
  warehouse: "المستودع غير موجود أو غير نشط",
  uom: "الوحدة غير معرّفة للمنتج",
  onlyDraft: "يُعدَّل ويُحذف الأمر في المسودة فقط",
  hasMovements: "على الأمر حركات: استخدم \"آخر استلام\" ثم الإغلاق",
  cannotCancel: "لا يُلغى أمر في هذه الحالة",
} as const;

export interface OrderDraft {
  id?: string;
  productItemId: string;
  bomId: string;
  qty: number;
  uomId: string;
  plannedStart: string;
  plannedEnd: string;
  priority: OrderPriority;
  receiptWarehouseId: string;
  source: Exclude<OrderSource, "parent_order">;
  salesOrderRef: string | null;
  notes: string;
}
export type OrderErrors = Partial<Record<keyof OrderDraft, string>>;

/** Active manufacture BOMs of a product (PO-17), default first. */
export function activeBomsOf(boms: Bom[], itemId: string): Bom[] {
  return boms.filter((b) => b.productItemId === itemId && b.status === "active" && b.type === "manufacture").sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.version - a.version);
}

export function validateOrderDraft(d: OrderDraft, ctx: { boms: Bom[]; items: Item[]; warehouses: Warehouse[] }): OrderErrors {
  const e: OrderErrors = {};
  const item = ctx.items.find((i) => i.id === d.productItemId);
  if (!d.productItemId) e.productItemId = ORDER_MSG.required;
  else if (ctx.boms.some((b) => b.productItemId === d.productItemId && b.type === "phantom" && b.status === "active")) e.productItemId = ORDER_MSG.phantom;
  else if (!activeBomsOf(ctx.boms, d.productItemId).length) e.productItemId = ORDER_MSG.noBom;
  if (d.productItemId && !e.productItemId) {
    if (!d.bomId) e.bomId = ORDER_MSG.required;
    else if (!activeBomsOf(ctx.boms, d.productItemId).some((b) => b.id === d.bomId)) e.bomId = ORDER_MSG.bomInactive;
  }
  if (!d.qty || Number.isNaN(d.qty)) e.qty = ORDER_MSG.required;
  else if (d.qty < 0) e.qty = ORDER_MSG.qtyPositive;
  if (item && d.uomId && d.uomId !== item.baseUomId && !item.uoms.some((u) => u.uomId === d.uomId)) e.uomId = ORDER_MSG.uom;
  if (!d.uomId) e.uomId = ORDER_MSG.required;
  if (!d.plannedStart) e.plannedStart = ORDER_MSG.required;
  if (!d.plannedEnd) e.plannedEnd = ORDER_MSG.required;
  else if (d.plannedStart && d.plannedEnd < d.plannedStart) e.plannedEnd = ORDER_MSG.dates;
  const wh = ctx.warehouses.find((w) => w.id === d.receiptWarehouseId);
  if (!d.receiptWarehouseId) e.receiptWarehouseId = ORDER_MSG.required;
  else if (!wh || !wh.isActive) e.receiptWarehouseId = ORDER_MSG.warehouse;
  if (d.source === "sales_order" && !d.salesOrderRef?.trim()) e.salesOrderRef = ORDER_MSG.required;
  return e;
}

/** Any execution movement (issue, receipt, confirmation) — PO-14 / PO-15. */
export const hasMovements = (o: ProductionOrder) =>
  o.receivedQty > 0 || o.components.some((l) => l.issuedQty > 0) || o.workOrders.some((w) => w.status === "done" || w.actual.runH > 0 || w.actual.good > 0);

/** PO-18: manual lines not fully issued */
export const hasManualToIssue = (o: ProductionOrder) => o.components.some((l) => l.issueMethod === "manual" && l.issuedQty < l.plannedQty);

export function cancelBlocker(o: ProductionOrder): string | null {
  if (o.status !== "draft" && o.status !== "released" && o.status !== "in_progress") return ORDER_MSG.cannotCancel;
  if (hasMovements(o)) return ORDER_MSG.hasMovements;
  return null;
}

export interface CancelResult {
  /** The order and its sub-orders that had not started */
  cancelled: string[];
  /** Sub-orders that had started: kept and detached from the parent */
  detached: string[];
}

/** Sub-orders that would be cancelled / detached (for the dialog warning). */
export function cancelImpact(orders: ProductionOrder[], orderId: string): CancelResult {
  const cancelled: string[] = [];
  const detached: string[] = [];
  const walk = (id: string) => {
    for (const c of orders.filter((x) => x.parentOrderId === id && isOpen(x))) {
      if (hasMovements(c)) detached.push(c.id);
      else {
        cancelled.push(c.id);
        walk(c.id);
      }
    }
  };
  walk(orderId);
  return { cancelled, detached };
}

/** PO-14: cancel (no movements) — releases reservations and expected receipts, cancels sub-orders not started. */
export function cancelOrder(orders: ProductionOrder[], balances: InventoryBalance[], orderId: string, at: string): CancelResult {
  const o = orders.find((x) => x.id === orderId)!;
  const block = cancelBlocker(o);
  if (block) throw new Error(block);
  const impact = cancelImpact(orders, orderId);
  for (const id of [orderId, ...impact.cancelled]) {
    const x = orders.find((y) => y.id === id)!;
    if (isOpen(x)) releaseReservations(orders, balances, id);
    x.status = "cancelled";
    x.cancelledAt = at;
    x.updatedAt = at;
  }
  for (const id of impact.detached) {
    const x = orders.find((y) => y.id === id)!;
    x.parentOrderId = null;
    x.parentComponentLineId = null;
    x.updatedAt = at;
  }
  return { cancelled: [orderId, ...impact.cancelled], detached: impact.detached };
}
