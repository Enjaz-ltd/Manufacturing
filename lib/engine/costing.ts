/**
 * Stock movements with their cost (spec-inventory GI-9, GR-5, RT-2, CR-1). Pure TypeScript, no React.
 * Functions mutate the given ledger (plain arrays or immer drafts). Quantities are in base units,
 * unit costs per base unit; amounts are rounded to 2 decimals.
 *
 *   average  — moving average per item × warehouse (`balance.avgCost`)
 *   fifo     — cost layers, oldest first
 *   standard — `item.standardCost`
 */
import type { Batch, BatchUse, CostLayer, InventoryBalance, LayerUse } from "@/lib/types/inventory";
import type { Item } from "@/lib/types/reference";
import { round6 } from "./explode";

const EPS = 1e-9;
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface StockLedger {
  balances: InventoryBalance[];
  batches: Batch[];
  layers: CostLayer[];
}

export const COST_MSG = {
  noStock: (item: string, wh: string, need: number, have: number) => `الرصيد غير كافٍ: ${item} في ${wh} — المطلوب ${need} والمتوفر ${have}`,
  layerUsed: (item: string) => `لا يمكن العكس: صُرف جزء من كمية ${item} المستلمة بهذا المستند`,
  batchUsed: (code: string) => `لا يمكن العكس: الدفعة ${code} لم يعد فيها الكمية نفسها`,
} as const;

export function balanceOf(ledger: StockLedger, itemId: string, warehouseId: string): InventoryBalance {
  let b = ledger.balances.find((x) => x.itemId === itemId && x.warehouseId === warehouseId);
  if (!b) {
    b = { itemId, warehouseId, onHand: 0, avgCost: 0 };
    ledger.balances.push(b);
    b = ledger.balances[ledger.balances.length - 1];
  }
  return b;
}

const layersOf = (ledger: StockLedger, itemId: string, warehouseId: string) =>
  ledger.layers
    .filter((l) => l.itemId === itemId && l.warehouseId === warehouseId && l.qty > EPS)
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1));

/** FIFO: the balance's cost is the value of the remaining layers. */
function syncFifoCost(ledger: StockLedger, itemId: string, warehouseId: string) {
  const b = balanceOf(ledger, itemId, warehouseId);
  const ls = layersOf(ledger, itemId, warehouseId);
  const qty = ls.reduce((s, l) => s + l.qty, 0);
  if (qty > EPS) b.avgCost = round6(ls.reduce((s, l) => s + l.qty * l.unitCost, 0) / qty);
}

export interface OutCost {
  unitCost: number;
  amount: number;
  layers: LayerUse[];
}

/** Cost of taking `qty` out, without changing anything. */
export function previewOut(ledger: StockLedger, item: Item, warehouseId: string, qty: number): OutCost {
  if (item.costMethod === "fifo") {
    let left = qty;
    const uses: LayerUse[] = [];
    for (const l of layersOf(ledger, item.id, warehouseId)) {
      if (left <= EPS) break;
      const take = round6(Math.min(left, l.qty));
      uses.push({ layerId: l.id, qty: take, unitCost: l.unitCost });
      left = round6(left - take);
    }
    // Stock without layers (should not happen) is valued at the balance cost.
    const tail = left > EPS ? left * balanceOf(ledger, item.id, warehouseId).avgCost : 0;
    const amount = round2(uses.reduce((s, u) => s + u.qty * u.unitCost, 0) + tail);
    return { unitCost: qty > EPS ? round6(amount / qty) : 0, amount, layers: uses };
  }
  const unit = item.costMethod === "standard" ? (item.standardCost ?? 0) : ledger.balances.find((b) => b.itemId === item.id && b.warehouseId === warehouseId)?.avgCost ?? 0;
  return { unitCost: unit, amount: round2(qty * unit), layers: [] };
}

/** GI-9: take stock out at its real cost. The caller checks availability first. */
export function stockOut(ledger: StockLedger, item: Item, warehouseId: string, qty: number, batchUses: BatchUse[]): OutCost {
  const cost = previewOut(ledger, item, warehouseId, qty);
  const b = balanceOf(ledger, item.id, warehouseId);
  b.onHand = round6(b.onHand - qty);
  for (const u of cost.layers) {
    const l = ledger.layers.find((x) => x.id === u.layerId)!;
    l.qty = round6(l.qty - u.qty);
  }
  for (const u of batchUses) {
    const bt = ledger.batches.find((x) => x.id === u.batchId)!;
    bt.qty = round6(bt.qty - u.qty);
  }
  if (item.costMethod === "fifo") syncFifoCost(ledger, item.id, warehouseId);
  return cost;
}

export interface InResult {
  layers: LayerUse[];
}

/**
 * Put stock in at `unitCost` (receipt, return, other receipt). FIFO items get a new layer; average items
 * re-average; standard items stay at standard. `batchUses` must already exist (see `receiveBatch`).
 */
export function stockIn(
  ledger: StockLedger,
  item: Item,
  warehouseId: string,
  qty: number,
  unitCost: number,
  opts: { date: string; docId: string; layerId: string; batchUses: BatchUse[] },
): InResult {
  const b = balanceOf(ledger, item.id, warehouseId);
  let layers: LayerUse[] = [];
  if (item.costMethod === "fifo") {
    ledger.layers.push({ id: opts.layerId, itemId: item.id, warehouseId, date: opts.date, qty: round6(qty), originalQty: round6(qty), unitCost, sourceDocId: opts.docId });
    layers = [{ layerId: opts.layerId, qty: round6(qty), unitCost }];
    b.onHand = round6(b.onHand + qty);
    syncFifoCost(ledger, item.id, warehouseId);
  } else if (item.costMethod === "standard") {
    b.onHand = round6(b.onHand + qty);
    b.avgCost = item.standardCost ?? unitCost;
  } else {
    const before = Math.max(0, b.onHand);
    b.avgCost = before + qty > EPS ? round6((before * b.avgCost + qty * unitCost) / (before + qty)) : unitCost;
    b.onHand = round6(b.onHand + qty);
  }
  for (const u of opts.batchUses) {
    const bt = ledger.batches.find((x) => x.id === u.batchId)!;
    bt.qty = round6(bt.qty + u.qty);
  }
  return { layers };
}

/** CR-1 for an issue: put back exactly what it took — the same layers and batches at the same cost. */
export function restoreOut(ledger: StockLedger, item: Item, warehouseId: string, qty: number, cost: OutCost, batchUses: BatchUse[], opts: { date: string; docId: string; layerId: string }) {
  const b = balanceOf(ledger, item.id, warehouseId);
  if (item.costMethod === "fifo") {
    cost.layers.forEach((u, i) => {
      const l = ledger.layers.find((x) => x.id === u.layerId);
      if (l) l.qty = round6(l.qty + u.qty);
      else ledger.layers.push({ id: `${opts.layerId}-${i + 1}`, itemId: item.id, warehouseId, date: opts.date, qty: u.qty, originalQty: u.qty, unitCost: u.unitCost, sourceDocId: opts.docId });
    });
    b.onHand = round6(b.onHand + qty);
    syncFifoCost(ledger, item.id, warehouseId);
  } else if (item.costMethod === "standard") {
    b.onHand = round6(b.onHand + qty);
  } else {
    const before = Math.max(0, b.onHand);
    b.avgCost = before + qty > EPS ? round6((before * b.avgCost + cost.amount) / (before + qty)) : cost.unitCost;
    b.onHand = round6(b.onHand + qty);
  }
  for (const u of batchUses) {
    const bt = ledger.batches.find((x) => x.id === u.batchId)!;
    bt.qty = round6(bt.qty + u.qty);
  }
}

/** Why a stock-in cannot be reversed now (its quantity was used since), or null. */
export function reverseInBlocker(ledger: StockLedger, item: Item, warehouseId: string, qty: number, layers: LayerUse[], batchUses: BatchUse[]): string | null {
  const b = ledger.balances.find((x) => x.itemId === item.id && x.warehouseId === warehouseId);
  if (!b || b.onHand + 1e-6 < qty) return COST_MSG.noStock(item.name, warehouseId, qty, b?.onHand ?? 0);
  for (const u of layers) {
    const l = ledger.layers.find((x) => x.id === u.layerId);
    if (!l || l.qty + 1e-6 < u.qty) return COST_MSG.layerUsed(item.name);
  }
  for (const u of batchUses) {
    const bt = ledger.batches.find((x) => x.id === u.batchId);
    if (!bt || bt.qty + 1e-6 < u.qty) return COST_MSG.batchUsed(bt?.code ?? u.batchId);
  }
  return null;
}

/** CR-1 for a receipt / return: take back what it put in, at the same amount. */
export function reverseIn(ledger: StockLedger, item: Item, warehouseId: string, qty: number, amount: number, layers: LayerUse[], batchUses: BatchUse[]) {
  const b = balanceOf(ledger, item.id, warehouseId);
  if (item.costMethod === "fifo") {
    for (const u of layers) {
      const l = ledger.layers.find((x) => x.id === u.layerId)!;
      l.qty = round6(l.qty - u.qty);
    }
    b.onHand = round6(b.onHand - qty);
    syncFifoCost(ledger, item.id, warehouseId);
  } else if (item.costMethod === "standard") {
    b.onHand = round6(b.onHand - qty);
  } else {
    const after = round6(b.onHand - qty);
    if (after > EPS) b.avgCost = round6(Math.max(0, b.onHand * b.avgCost - amount) / after);
    b.onHand = after;
  }
  for (const u of batchUses) {
    const bt = ledger.batches.find((x) => x.id === u.batchId)!;
    bt.qty = round6(bt.qty - u.qty);
  }
}

export const RECEIVE_BATCH_MSG = {
  dates: (code: string) => `رقم الدفعة ${code} موجود بتواريخ إنتاج أو انتهاء مختلفة`,
  required: "رقم الدفعة إلزامي لصنف متتبَّع بالدفعات",
  expiry: "تاريخ الانتهاء إلزامي لصنف له تاريخ انتهاء",
} as const;

export interface BatchInput {
  code: string;
  productionDate: string;
  expiryDate: string | null;
}

/** GR-4: an existing code must have the same dates. */
export function receiveBatchBlocker(batches: Batch[], item: Item, input: BatchInput | null): string | null {
  if (item.tracking !== "batch") return null;
  if (!input?.code.trim()) return RECEIVE_BATCH_MSG.required;
  if (item.hasExpiry && !input.expiryDate) return RECEIVE_BATCH_MSG.expiry;
  const same = batches.find((b) => b.itemId === item.id && b.code === input.code.trim());
  if (same && (same.productionDate !== input.productionDate || (same.expiryDate ?? null) !== (input.expiryDate ?? null))) return RECEIVE_BATCH_MSG.dates(input.code);
  return null;
}

/** Find or create the batch a receipt goes into (qty 0 — `stockIn` adds the quantity). */
export function receiveBatch(ledger: StockLedger, item: Item, warehouseId: string, input: BatchInput, opts: { newId: string; at: string; docId: string }): Batch {
  const code = input.code.trim();
  const found = ledger.batches.find((b) => b.itemId === item.id && b.warehouseId === warehouseId && b.code === code);
  if (found) return found;
  ledger.batches.push({ id: opts.newId, code, itemId: item.id, warehouseId, qty: 0, productionDate: input.productionDate, expiryDate: input.expiryDate, receivedAt: opts.at, status: "available", sourceDocId: opts.docId });
  return ledger.batches[ledger.batches.length - 1];
}
