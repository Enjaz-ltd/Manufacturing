/**
 * Stock documents against production orders (spec-inventory §4): goods issue (manual / backflush),
 * production receipt, component return, a simplified other receipt, and corrections.
 * Every function validates first and throws `StockError` without changing anything, then applies the
 * document to the world (plain arrays or immer drafts): stock, cost, batches, journal, order lines,
 * reservations and order status. Pure TypeScript, no React.
 */
import type { Batch, BatchUse, GoodsIssue, GoodsIssueLine, GoodsReceipt, GoodsReceiptLine, IssueSource } from "@/lib/types/inventory";
import type { Bom, ManufacturingSettings, OrderComponent, ProductionOrder } from "@/lib/types/manufacturing";
import type { Item, Uom, Warehouse } from "@/lib/types/reference";
import { pickBatches, validateBatchUses } from "./batches";
import {
  receiveBatch,
  receiveBatchBlocker,
  restoreOut,
  reverseIn,
  reverseInBlocker,
  round2,
  stockIn,
  stockOut,
  type BatchInput,
  type StockLedger,
} from "./costing";
import { convert, round6 } from "./explode";
import { hasMovements } from "./orders";
import { issueJournal, POST_MSG, receiptJournal, reverseJournal, SUPPLIERS_ACCOUNT } from "./posting";
import { autoReserve, committed, isOpen, needQty, onHand, releaseReservations, reserveOrder, trimReservations, type ReservationMove } from "./reservation";

const EPS = 1e-9;

export interface StockWorld extends StockLedger {
  orders: ProductionOrder[];
  issues: GoodsIssue[];
  receipts: GoodsReceipt[];
}

export interface StockContext {
  items: Item[];
  uoms: Uom[];
  warehouses: Warehouse[];
  boms: Bom[];
  settings: ManufacturingSettings;
}

export interface StockMeta {
  date: string;
  at: string;
  by: string;
  newId: (prefix: string) => string;
  nextNumber: (kind: "goodsIssue" | "goodsReceipt" | "journal" | "confirmation" | "closing") => string;
}

export class StockError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join("\n"));
  }
}

export const STOCK_MSG = {
  orderNotOpen: "الأمر ليس مُطلقاً أو قيد التنفيذ",
  orderNotReturnable: "الإرجاع متاح للأمر المُطلق أو قيد التنفيذ أو المُنتَج فقط",
  qtyPositive: (item: string) => `الكمية يجب أن تكون أكبر من صفر: ${item}`,
  noLines: "لا أسطر في المستند",
  warehouse: (wh: string) => `المستودع ${wh} غير نشط أو ليس من المنظمة`,
  noStock: (item: string, wh: string, need: number, have: number) => `الكمية غير متوفرة: ${item} في ${wh} — المطلوب ${need} والمتاح ${have} (بعد طرح المحجوز لأوامر أخرى)`,
  backflushShort: (item: string, wh: string, need: number, have: number) => `صرف آلي (Backflush): نقص ${item} في ${wh} — المطلوب ${need} والمتاح ${have}`,
  batchShort: (item: string, wh: string) => `لا دفعات متاحة كافية: ${item} في ${wh}`,
  policy: (item: string, max: number) => `سياسة الاستهلاك "مقيّد": لا يتجاوز صرف ${item} ${max} (المخطط + نسبة السماح)`,
  unplannedStrict: (item: string) => `${item} ليس مكوّناً في الأمر، والمواد غير المخططة مسموحة في سياسة "مرن" فقط`,
  notSubstitute: (item: string, of: string) => `${item} ليس بديلاً معرَّفاً للمكوّن ${of}`,
  subOrderOpen: (item: string, n: string) => `تحذير: ${item} من أمر فرعي (${n}) لم يُستلم بعد — الرصيد المتوفر هو الحَكَم`,
  overproduction: (max: number) => `الاستلام التراكمي يتجاوز كمية الأمر مع نسبة الإنتاج الزائد (${max})`,
  lastOperation: (good: number) => `الاستلام التراكمي يتجاوز سليم آخر عملية (${good})`,
  zeroReceipt: "الكمية صفر مقبولة فقط مع \"آخر استلام — أنهِ الأمر\" وعلى الأمر حركات",
  returnMore: (item: string, max: number) => `الإرجاع يتجاوز صافي المصروف من ${item} (${max})`,
  corrected: "المستند مُصحَّح مسبقاً",
  isCorrection: "مستند التصحيح لا يُصحَّح",
  orderClosed: "الأمر مغلق: لا تصحيح بعد الإغلاق",
  viaTrigger: (n: string) => `صرف آلي من ${n}: يُصحَّح بتصحيح المستند المُطلِق`,
  unitCost: (item: string) => `تكلفة الوحدة يجب ألا تكون سالبة: ${item}`,
} as const;

// ---- helpers ---------------------------------------------------------------

const itemOf = (ctx: StockContext, id: string) => ctx.items.find((i) => i.id === id)!;
const whCode = (ctx: StockContext, id: string) => ctx.warehouses.find((w) => w.id === id)?.code ?? id;
const orderOf = (world: StockWorld, id: string) => world.orders.find((o) => o.id === id)!;
const baseFactor = (item: Item, uomId: string) => convert(item, 1, uomId, item.baseUomId) || 1;

/** What one order may still take: on hand − reservations of the other orders (base unit). */
export function availableForOrder(world: StockWorld, itemId: string, warehouseId: string, orderId: string): number {
  return Math.max(0, round6(onHand(world.balances, itemId, warehouseId) - committed(world.orders, itemId, warehouseId, orderId)));
}

/** Net issued of an original line in its own unit, counting what substitutes covered. */
export const coveredQty = (l: OrderComponent) => round6(l.issuedQty - l.returnedQty + (l.substitutedQty ?? 0));

function warehouseError(ctx: StockContext, whId: string): string | null {
  const w = ctx.warehouses.find((x) => x.id === whId);
  return !w || !w.isActive ? STOCK_MSG.warehouse(whCode(ctx, whId)) : null;
}

function equivalentOf(original: OrderComponent, itemId: string): number | undefined {
  return original.substitutes.find((s) => s.itemId === itemId)?.equivalentQty;
}

// ---- issue -----------------------------------------------------------------

export interface IssueLineDraft {
  /** Original order line; null = unplanned material (flexible policy only) */
  componentLineId: string | null;
  itemId: string;
  qty: number;
  uomId: string;
  warehouseId: string;
  /** null = picked automatically (FEFO / FIFO) */
  batches?: BatchUse[] | null;
  /** Set when `itemId` is a substitute of `componentLineId` */
  isSubstitute?: boolean;
}

export interface IssueDraft {
  orderId: string;
  date: string;
  lines: IssueLineDraft[];
  notes?: string;
  source?: IssueSource;
  triggeredBy?: string | null;
}

/** GI-4: original first, then substitutes by priority (auto strategy), within what the order may take. */
export function suggestLineIssue(world: StockWorld, ctx: StockContext, o: ProductionOrder, l: OrderComponent, qty: number, taken = new Map<string, number>()): { lines: IssueLineDraft[]; short: number } {
  const lines: IssueLineDraft[] = [];
  const key = (i: string, w: string) => `${i}|${w}`;
  const avail = (i: string, w: string) => Math.max(0, availableForOrder(world, i, w, o.id) - (taken.get(key(i, w)) ?? 0));
  const take = (i: string, w: string, base: number) => taken.set(key(i, w), (taken.get(key(i, w)) ?? 0) + base);
  const own = round6(Math.min(qty, avail(l.itemId, l.issueWarehouseId) / (l.stockFactor || 1)));
  if (own > EPS) {
    lines.push({ componentLineId: l.id, itemId: l.itemId, qty: own, uomId: l.uomId, warehouseId: l.issueWarehouseId, batches: null });
    take(l.itemId, l.issueWarehouseId, own * l.stockFactor);
  }
  let left = round6(qty - Math.max(0, own));
  if (left > EPS && l.substitutionStrategy === "auto_by_availability") {
    for (const s of [...l.substitutes].sort((a, b) => a.priority - b.priority)) {
      if (left <= EPS) break;
      const item = itemOf(ctx, s.itemId);
      const f = baseFactor(item, s.uomId);
      const subQty = round6(Math.min(left * s.equivalentQty, avail(s.itemId, l.issueWarehouseId) / f));
      if (subQty <= EPS) continue;
      lines.push({ componentLineId: l.id, itemId: s.itemId, qty: subQty, uomId: s.uomId, warehouseId: l.issueWarehouseId, batches: null, isSubstitute: true });
      take(s.itemId, l.issueWarehouseId, subQty * f);
      left = round6(left - subQty / s.equivalentQty);
    }
  }
  return { lines, short: Math.max(0, left) };
}

/** "صرف المواد": the manual lines still to issue, prefilled (GI-4 / GI-5). */
export function suggestIssue(world: StockWorld, ctx: StockContext, orderId: string): { lines: IssueLineDraft[]; short: { lineId: string; qty: number }[] } {
  const o = orderOf(world, orderId);
  const taken = new Map<string, number>();
  const lines: IssueLineDraft[] = [];
  const short: { lineId: string; qty: number }[] = [];
  for (const l of [...o.components].sort((a, b) => a.seq - b.seq)) {
    if (l.issueMethod !== "manual" || l.substituteForLineId || l.isUnplanned) continue;
    const need = needQty(l);
    if (need <= EPS) continue;
    const s = suggestLineIssue(world, ctx, o, l, need, taken);
    lines.push(...s.lines);
    if (s.short > EPS) short.push({ lineId: l.id, qty: s.short });
  }
  return { lines, short };
}

interface ResolvedIssueLine {
  draft: IssueLineDraft;
  item: Item;
  /** Original order line (null for a new unplanned line) */
  original: OrderComponent | null;
  /** Existing line the quantity goes to (substitute / unplanned lines may be created) */
  target: OrderComponent | null;
  stockQty: number;
  /** Original-line units this line covers */
  covers: number;
  batches: BatchUse[];
}

export interface IssueCheck {
  errors: string[];
  warnings: string[];
  lines: ResolvedIssueLine[];
}

/** GI-1 … GI-8, GI-10 without changing anything. */
export function checkIssue(world: StockWorld, ctx: StockContext, d: IssueDraft): IssueCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const o = orderOf(world, d.orderId);
  const backflush = d.source === "backflush";
  if (!o || !isOpen(o)) return { errors: [STOCK_MSG.orderNotOpen], warnings, lines: [] };
  const lines = d.lines.filter((l) => l.qty > EPS || !backflush);
  if (!lines.length) return { errors: [STOCK_MSG.noLines], warnings, lines: [] };
  const strict = o.rules?.consumptionPolicy !== "flexible";
  const resolved: ResolvedIssueLine[] = [];

  for (const dl of lines) {
    const item = itemOf(ctx, dl.itemId);
    if (!(dl.qty > EPS)) errors.push(STOCK_MSG.qtyPositive(item?.name ?? dl.itemId));
    const whErr = warehouseError(ctx, dl.warehouseId);
    if (whErr) errors.push(whErr);
    let original = dl.componentLineId ? o.components.find((c) => c.id === dl.componentLineId) ?? null : null;
    if (!original && !dl.isSubstitute) original = o.components.find((c) => c.itemId === dl.itemId && !c.substituteForLineId) ?? null;
    let target: OrderComponent | null = null;
    let covers = 0;
    if (dl.isSubstitute) {
      const eq = original ? equivalentOf(original, dl.itemId) : undefined;
      if (!original || !eq) {
        errors.push(STOCK_MSG.notSubstitute(item?.name ?? dl.itemId, original ? itemOf(ctx, original.itemId).name : "—"));
        continue;
      }
      target = o.components.find((c) => c.substituteForLineId === original!.id && c.itemId === dl.itemId) ?? null;
      covers = round6(dl.qty / eq);
    } else if (original) {
      target = original;
      covers = dl.qty;
    } else if (strict) {
      errors.push(STOCK_MSG.unplannedStrict(item?.name ?? dl.itemId));
      continue;
    }
    const stockQty = round6(dl.qty * baseFactor(item, dl.uomId));
    resolved.push({ draft: dl, item, original, target, stockQty, covers, batches: [] });
  }

  // GI-2: restricted policy on the equivalent quantity, per original line.
  if (strict) {
    const add = new Map<string, number>();
    for (const r of resolved) if (r.original) add.set(r.original.id, (add.get(r.original.id) ?? 0) + r.covers);
    for (const [id, more] of add) {
      const l = o.components.find((c) => c.id === id)!;
      if (l.isUnplanned) continue;
      const max = round6(l.plannedQty * (1 + (o.rules?.issueTolerancePct ?? 0) / 100));
      if (coveredQty(l) + more > max + 1e-6) errors.push(STOCK_MSG.policy(itemOf(ctx, l.itemId).name, max));
    }
  }

  // GI-1 / GI-10: availability per item × warehouse, after the other orders' reservations.
  const need = new Map<string, { item: Item; wh: string; qty: number }>();
  for (const r of resolved) {
    const k = `${r.item.id}|${r.draft.warehouseId}`;
    const cur = need.get(k) ?? { item: r.item, wh: r.draft.warehouseId, qty: 0 };
    cur.qty = round6(cur.qty + r.stockQty);
    need.set(k, cur);
  }
  for (const { item, wh, qty } of need.values()) {
    const have = availableForOrder(world, item.id, wh, o.id);
    if (qty > have + 1e-6) errors.push((backflush ? STOCK_MSG.backflushShort : STOCK_MSG.noStock)(item.name, whCode(ctx, wh), qty, have));
  }

  // GI-5 / GI-6: batches of tracked items.
  const usedByDoc = new Map<string, number>();
  for (const r of resolved) {
    if (r.item.tracking !== "batch") continue;
    const pinned = r.target?.pinnedBatchId ?? null;
    if (r.draft.batches?.length) {
      const err = validateBatchUses(r.draft.batches, world.batches, world.orders, r.stockQty, { date: d.date, orderId: o.id, pinnedBatchId: pinned });
      if (err) errors.push(err);
      r.batches = r.draft.batches.map((u) => ({ ...u }));
    } else {
      // Batches already taken by earlier lines of this document are not offered again.
      const shadow: Batch[] = world.batches.map((b) => ({ ...b, qty: round6(b.qty - (usedByDoc.get(b.id) ?? 0)) }));
      const pick = pickBatches(shadow, world.orders, r.item, r.draft.warehouseId, r.stockQty, { date: d.date, orderId: o.id, pinnedBatchId: pinned });
      if (pick.short > EPS) errors.push(STOCK_MSG.batchShort(r.item.name, whCode(ctx, r.draft.warehouseId)));
      r.batches = pick.uses;
    }
    for (const u of r.batches) usedByDoc.set(u.batchId, (usedByDoc.get(u.batchId) ?? 0) + u.qty);
  }

  // GI-8: semi-finished whose sub-order is not received yet (warning only).
  for (const r of resolved) {
    if (!r.original) continue;
    const open = world.orders.find((c) => c.parentOrderId === o.id && c.parentComponentLineId === r.original!.id && isOpen(c) && c.receivedQty < c.qty);
    if (open) warnings.push(STOCK_MSG.subOrderOpen(r.item.name, open.number));
  }
  return { errors: [...new Set(errors)], warnings, lines: resolved };
}

function newSubstituteLine(o: ProductionOrder, original: OrderComponent, item: Item, uomId: string, warehouseId: string): OrderComponent {
  const n = o.components.filter((c) => c.substituteForLineId || c.isUnplanned).length + 1;
  return {
    ...original,
    id: `${o.id}-s${n}`,
    itemId: item.id,
    uomId,
    stockFactor: baseFactor(item, uomId),
    plannedQty: 0,
    reservedQty: 0,
    issuedQty: 0,
    returnedQty: 0,
    issueWarehouseId: warehouseId,
    substitutes: [],
    pinnedBatchId: null,
    isUnplanned: false,
    substituteForLineId: original.id,
    substitutedQty: 0,
  };
}

function newUnplannedLine(o: ProductionOrder, item: Item, uomId: string, warehouseId: string): OrderComponent {
  const n = o.components.filter((c) => c.substituteForLineId || c.isUnplanned).length + 1;
  return {
    id: `${o.id}-u${n}`,
    bomComponentId: "",
    seq: Math.max(0, ...o.components.map((c) => c.seq)) + 10,
    itemId: item.id,
    uomId,
    stockFactor: baseFactor(item, uomId),
    plannedQty: 0,
    reservedQty: 0,
    issuedQty: 0,
    returnedQty: 0,
    issueWarehouseId: warehouseId,
    issueMethod: "manual",
    bomOperationSeq: null,
    substitutes: [],
    substitutionStrategy: "manual",
    pinnedBatchId: null,
    fromPhantom: [],
    isUnplanned: true,
    substituteForLineId: null,
    substitutedQty: 0,
  };
}

export interface PostResult<T> {
  doc: T;
  warnings: string[];
  /** Automatic reservations that the movement caused (RS-1) */
  moves: ReservationMove[];
  /** Further documents posted with it (backflush issue, corrected backflush) */
  related: string[];
}

/** Applies a checked issue. */
function applyIssue(world: StockWorld, ctx: StockContext, d: IssueDraft, check: IssueCheck, meta: StockMeta): PostResult<GoodsIssue> {
  const o = orderOf(world, d.orderId);
  const id = meta.newId("gi");
  const number = meta.nextNumber("goodsIssue");
  const moves: ReservationMove[] = [];
  const freed = new Set<string>();
  const lines: GoodsIssueLine[] = check.lines.map((r) => {
    let target = r.target;
    if (!target) {
      target = r.original ? newSubstituteLine(o, r.original, r.item, r.draft.uomId, r.draft.warehouseId) : newUnplannedLine(o, r.item, r.draft.uomId, r.draft.warehouseId);
      o.components.push(target);
      target = o.components[o.components.length - 1];
    }
    const cost = stockOut(world, r.item, r.draft.warehouseId, r.stockQty, r.batches);
    target.issuedQty = round6(target.issuedQty + r.draft.qty);
    // GI-9: the reservation of the original line goes down (never below 0, never above what is still needed).
    const resLine = r.draft.isSubstitute ? r.original! : target;
    if (r.draft.isSubstitute) resLine.substitutedQty = round6((resLine.substitutedQty ?? 0) + r.covers);
    const before = resLine.reservedQty;
    resLine.reservedQty = Math.max(0, round6(Math.min(resLine.reservedQty - (r.draft.isSubstitute ? 0 : r.draft.qty), needQty(resLine))));
    const used = round6(before - resLine.reservedQty);
    if (r.draft.isSubstitute && used > EPS) freed.add(`${resLine.itemId}|${resLine.issueWarehouseId}`);
    return {
      id: meta.newId("gil"),
      componentLineId: target.id,
      itemId: r.item.id,
      qty: r.draft.qty,
      uomId: r.draft.uomId,
      stockQty: r.stockQty,
      warehouseId: r.draft.warehouseId,
      batches: r.batches,
      layers: cost.layers,
      substituteForItemId: r.draft.isSubstitute ? r.original!.itemId : null,
      unitCost: cost.unitCost,
      amount: cost.amount,
      reservedUsed: used,
    };
  });
  // A substitute that covered a reserved need frees that reservation for the waiting orders.
  for (const k of freed) {
    const [i, w] = k.split("|");
    moves.push(...autoReserve(world.orders, world.balances, i, w));
  }
  if (o.status === "released") o.status = "in_progress";
  o.updatedAt = meta.at;
  const amount = round2(lines.reduce((s, l) => s + l.amount, 0));
  const doc: GoodsIssue = {
    id,
    number,
    date: d.date,
    postedAt: meta.at,
    postedBy: meta.by,
    baseType: "production_order",
    productionOrderId: o.id,
    source: d.source ?? "manual",
    triggeredBy: d.triggeredBy ?? null,
    isCorrection: false,
    correctsId: null,
    correctedById: null,
    lines,
    journal: issueJournal(meta.nextNumber("journal"), d.date, o.number, lines.map((l) => ({ warehouseId: l.warehouseId, amount: l.amount })), ctx.warehouses, ctx.settings.wipAccount),
    amount,
    notes: d.notes ?? "",
  };
  world.issues.push(doc);
  return { doc, warnings: check.warnings, moves, related: [] };
}

/** Posts a goods issue against a production order. Throws `StockError` on any rule. */
export function postIssue(world: StockWorld, ctx: StockContext, d: IssueDraft, meta: StockMeta): PostResult<GoodsIssue> {
  const check = checkIssue(world, ctx, d);
  if (check.errors.length) throw new StockError(check.errors);
  return applyIssue(world, ctx, d, check, meta);
}

/** Backflush lines for a quantity of output (GR-6 on receipt; confirmations later). */
export function backflushDraft(world: StockWorld, ctx: StockContext, o: ProductionOrder, ratio: number, filter: (l: OrderComponent) => boolean, date: string, triggeredBy: string): IssueDraft {
  const taken = new Map<string, number>();
  const lines: IssueLineDraft[] = [];
  for (const l of o.components) {
    if (l.issueMethod !== "backflush" || l.substituteForLineId || l.isUnplanned || !filter(l)) continue;
    // The cumulative target is kept to the unit's step (whole cans, not 434.3), rounded up, never past the plan.
    const step = ctx.uoms.find((u) => u.id === l.uomId)?.roundingPrecision || 0;
    const raw = Math.min(l.plannedQty, l.plannedQty * ratio);
    const target = step > 0 ? Math.min(l.plannedQty, round6(Math.ceil(round6(raw / step)) * step)) : raw;
    const due = round6(target - coveredQty(l));
    if (due <= EPS) continue;
    const s = suggestLineIssue(world, ctx, o, l, due, taken);
    lines.push(...s.lines);
    // The shortage stays on the original line so the check reports it (GI-10).
    if (s.short > EPS) lines.push({ componentLineId: l.id, itemId: l.itemId, qty: s.short, uomId: l.uomId, warehouseId: l.issueWarehouseId, batches: null });
  }
  return { orderId: o.id, date, lines: mergeLines(lines), source: "backflush", triggeredBy };
}

function mergeLines(lines: IssueLineDraft[]): IssueLineDraft[] {
  const out: IssueLineDraft[] = [];
  for (const l of lines) {
    const same = out.find((x) => x.componentLineId === l.componentLineId && x.itemId === l.itemId && x.warehouseId === l.warehouseId && !!x.isSubstitute === !!l.isSubstitute);
    if (same) same.qty = round6(same.qty + l.qty);
    else out.push({ ...l });
  }
  return out;
}

// ---- production receipt ----------------------------------------------------

export interface ReceiptLineDraft {
  itemId: string;
  qty: number;
  warehouseId: string;
  batch: BatchInput | null;
}

export interface ReceiptDraft {
  orderId: string;
  date: string;
  /** Product, in the order unit */
  qty: number;
  warehouseId: string;
  batch: BatchInput | null;
  byProducts: ReceiptLineDraft[];
  isLastReceipt: boolean;
  notes?: string;
}

/** GR-4: suggested batch code `{order number}-{sequence}`. */
export function suggestBatchCode(world: StockWorld, o: ProductionOrder): string {
  const n = world.receipts.filter((r) => r.productionOrderId === o.id && r.kind === "production_receipt" && !r.isCorrection).length + 1;
  return `${o.number}-${n}`;
}

/** "استلام إنتاج" prefilled: the remaining quantity and the by-products in proportion. */
export function suggestReceipt(world: StockWorld, ctx: StockContext, orderId: string, date: string): ReceiptDraft {
  const o = orderOf(world, orderId);
  const last = o.workOrders[o.workOrders.length - 1];
  const qty = Math.max(0, round6((last ? last.actual.good : o.qty) - o.receivedQty));
  const code = suggestBatchCode(world, o);
  const product = itemOf(ctx, o.productItemId);
  return {
    orderId,
    date,
    qty,
    warehouseId: o.receiptWarehouseId,
    batch: product.tracking === "batch" ? { code, productionDate: date, expiryDate: null } : null,
    byProducts: o.byProducts.map((bp) => {
      const item = itemOf(ctx, bp.itemId);
      return { itemId: bp.itemId, qty: round6(Math.max(0, (bp.plannedQty * qty) / (o.qty || 1))), warehouseId: o.receiptWarehouseId, batch: item.tracking === "batch" ? { code, productionDate: date, expiryDate: null } : null };
    }),
    isLastReceipt: o.receivedQty + qty >= o.qty - EPS,
  };
}

/** GR-5: receipt value per line unit. */
function receiptUnitCost(o: ProductionOrder, item: Item, isByProduct: boolean): number {
  if (item.costMethod === "standard" && item.standardCost != null) return item.standardCost * baseFactor(item, isByProduct ? (o.byProducts.find((b) => b.itemId === item.id)?.uomId ?? item.baseUomId) : o.uomId);
  if (isByProduct) return o.plannedCost?.byProducts.find((b) => b.itemId === item.id)?.unitCost ?? 0;
  return o.plannedCost?.unitCost ?? 0;
}

export interface ReceiptCheck {
  errors: string[];
  warnings: string[];
  backflush: IssueDraft | null;
  backflushCheck: IssueCheck | null;
}

export function checkReceipt(world: StockWorld, ctx: StockContext, d: ReceiptDraft): ReceiptCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const o = orderOf(world, d.orderId);
  if (!o || !isOpen(o)) return { errors: [STOCK_MSG.orderNotOpen], warnings, backflush: null, backflushCheck: null };
  if (d.qty < 0) errors.push(STOCK_MSG.qtyPositive(itemOf(ctx, o.productItemId).name));
  if (d.qty <= EPS && !(d.isLastReceipt && hasMovements(o))) errors.push(STOCK_MSG.zeroReceipt);
  const total = round6(o.receivedQty + d.qty);
  const max = round6(o.qty * (1 + (o.rules?.overproductionPct ?? 0) / 100));
  if (total > max + 1e-6) errors.push(STOCK_MSG.overproduction(max));
  // GR-2: with operations, the cumulative receipt is at most the good quantity confirmed on the last one.
  const last = o.workOrders[o.workOrders.length - 1];
  if (last && d.qty > EPS && total > last.actual.good + 1e-6) errors.push(STOCK_MSG.lastOperation(last.actual.good));
  const whErr = warehouseError(ctx, d.warehouseId);
  if (whErr) errors.push(whErr);
  if (d.qty > EPS) {
    const err = receiveBatchBlocker(world.batches, itemOf(ctx, o.productItemId), d.batch);
    if (err) errors.push(err);
  }
  for (const bp of d.byProducts) {
    if (bp.qty < 0) errors.push(STOCK_MSG.qtyPositive(itemOf(ctx, bp.itemId).name));
    if (bp.qty <= EPS) continue;
    const e1 = warehouseError(ctx, bp.warehouseId);
    if (e1) errors.push(e1);
    const e2 = receiveBatchBlocker(world.batches, itemOf(ctx, bp.itemId), bp.batch);
    if (e2) errors.push(e2);
  }
  // GR-6: backflush of the lines not linked to an operation, in proportion to what is received.
  let backflush: IssueDraft | null = null;
  let backflushCheck: IssueCheck | null = null;
  if (d.qty > EPS) {
    const draft = backflushDraft(world, ctx, o, total / (o.qty || 1), (l) => l.bomOperationSeq == null, d.date, "");
    if (draft.lines.length) {
      backflush = draft;
      backflushCheck = checkIssue(world, ctx, draft);
      errors.push(...backflushCheck.errors);
    }
  }
  return { errors: [...new Set(errors)], warnings, backflush, backflushCheck };
}

function receiveLine(
  world: StockWorld,
  ctx: StockContext,
  docId: string,
  role: GoodsReceiptLine["role"],
  item: Item,
  qty: number,
  uomId: string,
  unitCostLine: number,
  warehouseId: string,
  batch: BatchInput | null,
  meta: StockMeta,
  componentLineId: string | null = null,
): GoodsReceiptLine {
  const stockQty = round6(qty * baseFactor(item, uomId));
  const amount = round2(qty * unitCostLine);
  const perBase = stockQty > EPS ? round6(amount / stockQty) : 0;
  const uses: BatchUse[] = [];
  if (item.tracking === "batch" && batch) {
    const b = receiveBatch(world, item, warehouseId, batch, { newId: meta.newId("bt"), at: meta.at, docId });
    uses.push({ batchId: b.id, qty: stockQty });
  }
  const layerId = meta.newId("lay");
  const res = stockIn(world, item, warehouseId, stockQty, perBase, { date: meta.date, docId, layerId, batchUses: uses });
  return { id: meta.newId("grl"), role, componentLineId, itemId: item.id, qty, uomId, stockQty, warehouseId, batches: uses, layers: res.layers, unitCost: perBase, amount };
}

/** GR-1 … GR-8: posts a production receipt (and its backflush issue). */
export function postReceipt(world: StockWorld, ctx: StockContext, d: ReceiptDraft, meta: StockMeta): PostResult<GoodsReceipt> {
  const check = checkReceipt(world, ctx, d);
  if (check.errors.length) throw new StockError(check.errors);
  const o = orderOf(world, d.orderId);
  const id = meta.newId("gr");
  const number = meta.nextNumber("goodsReceipt");
  const moves: ReservationMove[] = [];
  const related: string[] = [];

  // The backflush goes first: it is valued at the stock cost before the receipt.
  let backflushIssueId: string | null = null;
  if (check.backflush && check.backflushCheck) {
    const bf = applyIssue(world, ctx, { ...check.backflush, triggeredBy: number }, check.backflushCheck, meta);
    backflushIssueId = bf.doc.id;
    related.push(bf.doc.id);
    moves.push(...bf.moves);
  }

  const lines: GoodsReceiptLine[] = [];
  const product = itemOf(ctx, o.productItemId);
  if (d.qty > EPS) lines.push(receiveLine(world, ctx, id, "product", product, d.qty, o.uomId, receiptUnitCost(o, product, false), d.warehouseId, d.batch, meta));
  for (const bp of d.byProducts) {
    if (bp.qty <= EPS) continue;
    const item = itemOf(ctx, bp.itemId);
    const obp = o.byProducts.find((x) => x.itemId === bp.itemId);
    lines.push(receiveLine(world, ctx, id, "by_product", item, bp.qty, obp?.uomId ?? item.baseUomId, receiptUnitCost(o, item, true), bp.warehouseId, bp.batch, meta));
    if (obp) obp.receivedQty = round6(obp.receivedQty + bp.qty);
  }

  o.receivedQty = round6(o.receivedQty + d.qty);
  if (o.status === "released") o.status = "in_progress";
  o.updatedAt = meta.at;
  // GR-3 / GR-7: last receipt or the full quantity → produced; what is still held is released.
  if (d.isLastReceipt || o.receivedQty >= o.qty - EPS) {
    o.status = "produced";
    o.producedAt = meta.at;
    moves.push(...releaseReservations(world.orders, world.balances, o.id));
  }
  // RS-1 / GR-7: every stock-in feeds the waiting orders; a sub-order serves its parent line first.
  for (const l of lines) moves.push(...autoReserve(world.orders, world.balances, l.itemId, l.warehouseId, l.role === "product" ? (o.parentComponentLineId ?? undefined) : undefined));

  const doc: GoodsReceipt = {
    id,
    number,
    date: d.date,
    postedAt: meta.at,
    postedBy: meta.by,
    kind: "production_receipt",
    productionOrderId: o.id,
    isLastReceipt: d.isLastReceipt,
    sourceRef: null,
    backflushIssueId,
    isCorrection: false,
    correctsId: null,
    correctedById: null,
    lines,
    journal: receiptJournal(
      meta.nextNumber("journal"),
      d.date,
      o.number,
      lines.map((l) => ({ warehouseId: l.warehouseId, amount: l.amount })),
      ctx.warehouses,
      { account: ctx.settings.wipAccount, memo: POST_MSG.wip },
      POST_MSG.receipt,
    ),
    amount: round2(lines.reduce((s, l) => s + l.amount, 0)),
    notes: d.notes ?? "",
  };
  world.receipts.push(doc);
  return { doc, warnings: [...check.warnings, ...(check.backflushCheck?.warnings ?? [])], moves, related };
}

// ---- component return -----------------------------------------------------

export interface ReturnLineDraft {
  componentLineId: string;
  qty: number;
}

export interface ReturnDraft {
  orderId: string;
  date: string;
  lines: ReturnLineDraft[];
  notes?: string;
}

/** Live issue lines of an order line (not corrected, not corrections). */
function liveIssueLines(world: StockWorld, lineId: string): GoodsIssueLine[] {
  return world.issues.filter((g) => !g.isCorrection && !g.correctedById).flatMap((g) => g.lines.filter((l) => l.componentLineId === lineId));
}

function liveReturnLines(world: StockWorld, lineId: string): GoodsReceiptLine[] {
  return world.receipts.filter((r) => r.kind === "component_return" && !r.isCorrection && !r.correctedById).flatMap((r) => r.lines.filter((l) => l.componentLineId === lineId));
}

/** RT-2: original issue cost (per base unit), warehouse and batches still on the line. */
export function returnSource(world: StockWorld, lineId: string): { unitCost: number; warehouseId: string | null; batches: BatchUse[] } {
  const issued = liveIssueLines(world, lineId);
  const qty = issued.reduce((s, l) => s + l.stockQty, 0);
  const unitCost = qty > EPS ? round6(issued.reduce((s, l) => s + l.amount, 0) / qty) : 0;
  const net = new Map<string, number>();
  for (const l of issued) for (const u of l.batches) net.set(u.batchId, (net.get(u.batchId) ?? 0) + u.qty);
  for (const l of liveReturnLines(world, lineId)) for (const u of l.batches) net.set(u.batchId, (net.get(u.batchId) ?? 0) - u.qty);
  // Most recently issued first.
  const order = [...new Set(issued.flatMap((l) => l.batches.map((u) => u.batchId)).reverse())];
  return {
    unitCost,
    warehouseId: issued[issued.length - 1]?.warehouseId ?? null,
    batches: order.map((id) => ({ batchId: id, qty: round6(net.get(id) ?? 0) })).filter((u) => u.qty > EPS),
  };
}

/** "إرجاع مواد زائدة": every line with something issued, quantity left to the user. */
export function suggestReturn(world: StockWorld, orderId: string): ReturnLineDraft[] {
  const o = orderOf(world, orderId);
  return o.components.filter((l) => l.issuedQty - l.returnedQty > EPS).map((l) => ({ componentLineId: l.id, qty: 0 }));
}

export function checkReturn(world: StockWorld, ctx: StockContext, d: ReturnDraft): string[] {
  const errors: string[] = [];
  const o = orderOf(world, d.orderId);
  if (!o || !["released", "in_progress", "produced"].includes(o.status)) return [STOCK_MSG.orderNotReturnable];
  const lines = d.lines.filter((l) => l.qty > EPS);
  if (!lines.length) return [STOCK_MSG.noLines];
  for (const r of lines) {
    const l = o.components.find((c) => c.id === r.componentLineId)!;
    const max = round6(l.issuedQty - l.returnedQty);
    if (r.qty > max + 1e-6) errors.push(STOCK_MSG.returnMore(itemOf(ctx, l.itemId).name, max));
  }
  return errors;
}

/** RT-1 … RT-4: posts a component return at the original issue cost, to the issued batches. */
export function postReturn(world: StockWorld, ctx: StockContext, d: ReturnDraft, meta: StockMeta): PostResult<GoodsReceipt> {
  const errors = checkReturn(world, ctx, d);
  if (errors.length) throw new StockError(errors);
  const o = orderOf(world, d.orderId);
  const id = meta.newId("gr");
  const number = meta.nextNumber("goodsReceipt");
  const moves: ReservationMove[] = [];
  const lines: GoodsReceiptLine[] = [];
  for (const r of d.lines.filter((x) => x.qty > EPS)) {
    const l = o.components.find((c) => c.id === r.componentLineId)!;
    const item = itemOf(ctx, l.itemId);
    const src = returnSource(world, l.id);
    const wh = src.warehouseId ?? l.issueWarehouseId;
    const stockQty = round6(r.qty * l.stockFactor);
    const uses: BatchUse[] = [];
    if (item.tracking === "batch") {
      let left = stockQty;
      for (const u of src.batches) {
        if (left <= EPS) break;
        const q = round6(Math.min(left, u.qty));
        uses.push({ batchId: u.batchId, qty: q });
        left = round6(left - q);
      }
    }
    const amount = round2(stockQty * src.unitCost);
    const res = stockIn(world, item, wh, stockQty, src.unitCost, { date: d.date, docId: id, layerId: meta.newId("lay"), batchUses: uses });
    lines.push({ id: meta.newId("grl"), role: "component", componentLineId: l.id, itemId: item.id, qty: r.qty, uomId: l.uomId, stockQty, warehouseId: wh, batches: uses, layers: res.layers, unitCost: src.unitCost, amount });
    l.returnedQty = round6(l.returnedQty + r.qty);
    const original = l.substituteForLineId ? o.components.find((c) => c.id === l.substituteForLineId) : null;
    if (original) {
      const eq = equivalentOf(original, l.itemId) ?? 1;
      original.substitutedQty = Math.max(0, round6((original.substitutedQty ?? 0) - r.qty / eq));
    }
    // RT-4: the reservation comes back while the order is still running.
    moves.push(...autoReserve(world.orders, world.balances, item.id, wh, original ? undefined : l.id));
    if (original) moves.push(...autoReserve(world.orders, world.balances, original.itemId, original.issueWarehouseId, original.id));
  }
  o.updatedAt = meta.at;
  const doc: GoodsReceipt = {
    id,
    number,
    date: d.date,
    postedAt: meta.at,
    postedBy: meta.by,
    kind: "component_return",
    productionOrderId: o.id,
    isLastReceipt: false,
    sourceRef: null,
    backflushIssueId: null,
    isCorrection: false,
    correctsId: null,
    correctedById: null,
    lines,
    journal: receiptJournal(
      meta.nextNumber("journal"),
      d.date,
      o.number,
      lines.map((l) => ({ warehouseId: l.warehouseId, amount: l.amount })),
      ctx.warehouses,
      { account: ctx.settings.wipAccount, memo: POST_MSG.wip },
      POST_MSG.return,
    ),
    amount: round2(lines.reduce((s, l) => s + l.amount, 0)),
    notes: d.notes ?? "",
  };
  world.receipts.push(doc);
  return { doc, warnings: [], moves, related: [] };
}

// ---- other receipt (purchase placeholder) ----------------------------------

export interface OtherReceiptLineDraft {
  itemId: string;
  /** Base unit */
  qty: number;
  warehouseId: string;
  unitCost: number;
  batch: BatchInput | null;
}

export interface OtherReceiptDraft {
  date: string;
  sourceRef: string;
  lines: OtherReceiptLineDraft[];
  notes?: string;
}

export function checkOtherReceipt(world: StockWorld, ctx: StockContext, d: OtherReceiptDraft): string[] {
  const errors: string[] = [];
  const lines = d.lines.filter((l) => l.qty > EPS);
  if (!lines.length) return [STOCK_MSG.noLines];
  for (const l of lines) {
    const item = itemOf(ctx, l.itemId);
    const e1 = warehouseError(ctx, l.warehouseId);
    if (e1) errors.push(e1);
    if (l.unitCost < 0) errors.push(STOCK_MSG.unitCost(item.name));
    const e2 = receiveBatchBlocker(world.batches, item, l.batch);
    if (e2) errors.push(e2);
  }
  return [...new Set(errors)];
}

/** A simplified purchase receipt: Dr inventory / Cr suppliers, then automatic reservation (RS-1). */
export function postOtherReceipt(world: StockWorld, ctx: StockContext, d: OtherReceiptDraft, meta: StockMeta): PostResult<GoodsReceipt> {
  const errors = checkOtherReceipt(world, ctx, d);
  if (errors.length) throw new StockError(errors);
  const id = meta.newId("gr");
  const number = meta.nextNumber("goodsReceipt");
  const moves: ReservationMove[] = [];
  const lines = d.lines
    .filter((l) => l.qty > EPS)
    .map((l) => {
      const item = itemOf(ctx, l.itemId);
      const line = receiveLine(world, ctx, id, "other", item, l.qty, item.baseUomId, l.unitCost, l.warehouseId, l.batch, meta);
      moves.push(...autoReserve(world.orders, world.balances, item.id, l.warehouseId));
      return line;
    });
  const doc: GoodsReceipt = {
    id,
    number,
    date: d.date,
    postedAt: meta.at,
    postedBy: meta.by,
    kind: "other_receipt",
    productionOrderId: null,
    isLastReceipt: false,
    sourceRef: d.sourceRef.trim() || null,
    backflushIssueId: null,
    isCorrection: false,
    correctsId: null,
    correctedById: null,
    lines,
    journal: receiptJournal(
      meta.nextNumber("journal"),
      d.date,
      d.sourceRef.trim() || number,
      lines.map((l) => ({ warehouseId: l.warehouseId, amount: l.amount })),
      ctx.warehouses,
      { account: SUPPLIERS_ACCOUNT, memo: POST_MSG.supplier },
      POST_MSG.other,
    ),
    amount: round2(lines.reduce((s, l) => s + l.amount, 0)),
    notes: d.notes ?? "",
  };
  world.receipts.push(doc);
  return { doc, warnings: [], moves, related: [] };
}

// ---- corrections (CR-1, CR-2) ---------------------------------------------

function correctionBlocker(world: StockWorld, doc: GoodsIssue | GoodsReceipt, viaTrigger = false): string | null {
  if (doc.isCorrection) return STOCK_MSG.isCorrection;
  if (!viaTrigger && "source" in doc && doc.source === "backflush" && doc.triggeredBy) return STOCK_MSG.viaTrigger(doc.triggeredBy);
  if (doc.correctedById) return STOCK_MSG.corrected;
  const o = doc.productionOrderId ? world.orders.find((x) => x.id === doc.productionOrderId) : null;
  if (o?.status === "closed") return STOCK_MSG.orderClosed;
  return null;
}

/** Why an issue cannot be corrected, or null. */
export function issueCorrectionBlocker(world: StockWorld, issueId: string): string | null {
  return correctionBlocker(world, world.issues.find((g) => g.id === issueId)!);
}

/** Why a receipt / return cannot be corrected (its stock was used since), or null. */
export function receiptCorrectionBlocker(world: StockWorld, ctx: StockContext, receiptId: string): string | null {
  const r = world.receipts.find((x) => x.id === receiptId)!;
  const block = correctionBlocker(world, r);
  if (block) return block;
  for (const l of r.lines) {
    const err = reverseInBlocker(world, itemOf(ctx, l.itemId), l.warehouseId, l.stockQty, l.layers, l.batches);
    if (err) return err;
  }
  if (r.backflushIssueId) {
    const bf = world.issues.find((g) => g.id === r.backflushIssueId);
    if (bf && !bf.correctedById && correctionBlocker(world, bf, true)) return correctionBlocker(world, bf, true);
  }
  return null;
}

/** After a movement is taken back, an order with nothing left on it returns to "released". */
function settleStatus(o: ProductionOrder) {
  if (o.status === "in_progress" && !hasMovements(o)) o.status = "released";
}

/** CR-1: reverses an issue exactly — stock, layers, batches, journal, order line and reservation. */
export function correctIssue(world: StockWorld, ctx: StockContext, issueId: string, meta: StockMeta, viaTrigger = false): PostResult<GoodsIssue> {
  const g = world.issues.find((x) => x.id === issueId)!;
  const block = correctionBlocker(world, g, viaTrigger);
  if (block) throw new StockError([block]);
  const o = orderOf(world, g.productionOrderId);
  const id = meta.newId("gi");
  const number = meta.nextNumber("goodsIssue");
  const moves: ReservationMove[] = [];
  for (const l of g.lines) {
    const item = itemOf(ctx, l.itemId);
    restoreOut(world, item, l.warehouseId, l.stockQty, { unitCost: l.unitCost, amount: l.amount, layers: l.layers }, l.batches, { date: g.date, docId: id, layerId: meta.newId("lay") });
    const line = o.components.find((c) => c.id === l.componentLineId);
    if (!line) continue;
    line.issuedQty = Math.max(0, round6(line.issuedQty - l.qty));
    const original = line.substituteForLineId ? o.components.find((c) => c.id === line.substituteForLineId)! : line;
    if (line.substituteForLineId) {
      const eq = equivalentOf(original, line.itemId) ?? 1;
      original.substitutedQty = Math.max(0, round6((original.substitutedQty ?? 0) - l.qty / eq));
    }
    if (isOpen(o) && !o.noReservation) original.reservedQty = round6(Math.min(original.reservedQty + l.reservedUsed, needQty(original)));
    moves.push(...autoReserve(world.orders, world.balances, l.itemId, l.warehouseId, original.id));
  }
  settleStatus(o);
  o.updatedAt = meta.at;
  const doc: GoodsIssue = {
    ...plain(g),
    id,
    number,
    date: meta.date,
    postedAt: meta.at,
    postedBy: meta.by,
    isCorrection: true,
    correctsId: g.id,
    correctedById: null,
    journal: reverseJournal(g.journal, meta.nextNumber("journal"), meta.date),
    notes: "",
  };
  g.correctedById = id;
  world.issues.push(doc);
  return { doc, warnings: [], moves, related: [] };
}

/** CR-1: reverses a receipt (production / return / other), with the backflush it posted. */
export function correctReceipt(world: StockWorld, ctx: StockContext, receiptId: string, meta: StockMeta): PostResult<GoodsReceipt> {
  const r = world.receipts.find((x) => x.id === receiptId)!;
  const block = receiptCorrectionBlocker(world, ctx, receiptId);
  if (block) throw new StockError([block]);
  const o = r.productionOrderId ? orderOf(world, r.productionOrderId) : null;
  const id = meta.newId("gr");
  const number = meta.nextNumber("goodsReceipt");
  const moves: ReservationMove[] = [];
  const related: string[] = [];

  for (const l of r.lines) {
    const item = itemOf(ctx, l.itemId);
    reverseIn(world, item, l.warehouseId, l.stockQty, l.amount, l.layers, l.batches);
    if (o && l.role === "component") {
      const line = o.components.find((c) => c.id === l.componentLineId)!;
      line.returnedQty = Math.max(0, round6(line.returnedQty - l.qty));
      const original = line.substituteForLineId ? o.components.find((c) => c.id === line.substituteForLineId) : null;
      if (original) {
        const eq = equivalentOf(original, line.itemId) ?? 1;
        original.substitutedQty = round6((original.substitutedQty ?? 0) + l.qty / eq);
        original.reservedQty = Math.min(original.reservedQty, needQty(original));
      }
      line.reservedQty = Math.min(line.reservedQty, needQty(line));
    }
    if (o && l.role === "by_product") {
      const bp = o.byProducts.find((b) => b.itemId === l.itemId);
      if (bp) bp.receivedQty = Math.max(0, round6(bp.receivedQty - l.qty));
    }
    moves.push(...trimReservations(world.orders, world.balances, l.itemId, l.warehouseId));
  }

  if (o && r.kind === "production_receipt") {
    const product = r.lines.find((l) => l.role === "product");
    o.receivedQty = Math.max(0, round6(o.receivedQty - (product?.qty ?? 0)));
    if (r.backflushIssueId) {
      const bf = world.issues.find((g) => g.id === r.backflushIssueId);
      if (bf && !bf.correctedById) {
        const c = correctIssue(world, ctx, bf.id, meta, true);
        related.push(c.doc.id);
        moves.push(...c.moves);
      }
    }
    if (o.status === "produced") {
      o.status = "in_progress";
      o.producedAt = null;
      reserveOrder(world.orders, world.balances, o.id);
    }
  }
  if (o) {
    settleStatus(o);
    o.updatedAt = meta.at;
  }

  const doc: GoodsReceipt = {
    ...plain(r),
    id,
    number,
    date: meta.date,
    postedAt: meta.at,
    postedBy: meta.by,
    isCorrection: true,
    correctsId: r.id,
    correctedById: null,
    backflushIssueId: null,
    journal: reverseJournal(r.journal, meta.nextNumber("journal"), meta.date),
    notes: "",
  };
  r.correctedById = id;
  world.receipts.push(doc);
  return { doc, warnings: [], moves, related };
}

/** immer drafts cannot be cloned with structuredClone; JSON round-trip of plain data is enough here. */
function plain<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** Live stock movements of an order (for the order's documents tab). */
export function orderDocuments(world: Pick<StockWorld, "issues" | "receipts">, orderId: string) {
  return {
    issues: world.issues.filter((g) => g.productionOrderId === orderId),
    receipts: world.receipts.filter((r) => r.productionOrderId === orderId),
  };
}


// ---- preview ---------------------------------------------------------------

export interface DryRun<T> {
  /** The document as it would be posted (costs, batches, journal) — placeholder numbers */
  doc: T | null;
  errors: string[];
  warnings: string[];
  /** Further documents it would post (e.g. the receipt's backflush issue) */
  related: (GoodsIssue | GoodsReceipt)[];
}

/** Runs a posting on a copy of the world: the screens show exact costs and entries before "ترحيل". */
export function dryRun<T extends GoodsIssue | GoodsReceipt>(
  world: StockWorld,
  date: string,
  post: (w: StockWorld, meta: StockMeta) => PostResult<T>,
): DryRun<T> {
  const copy = plain({ orders: world.orders, balances: world.balances, batches: world.batches, layers: world.layers, issues: world.issues, receipts: world.receipts });
  let n = 0;
  const meta: StockMeta = { date, at: `${date}T00:00:00.000Z`, by: "", newId: (p) => `${p}-preview-${++n}`, nextNumber: () => "—" };
  try {
    const res = post(copy, meta);
    const related = res.related.map((id) => copy.issues.find((d) => d.id === id) ?? copy.receipts.find((d) => d.id === id)!).filter(Boolean);
    return { doc: res.doc, errors: [], warnings: res.warnings, related };
  } catch (e) {
    if (e instanceof StockError) return { doc: null, errors: e.errors, warnings: [], related: [] };
    throw e;
  }
}
