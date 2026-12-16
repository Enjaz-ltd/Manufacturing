import { beforeEach, describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import rateSeed from "@/mock-data/manufacturing/overhead-rates.json";
import settingsSeed from "@/mock-data/manufacturing/settings.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import itemSeed from "@/mock-data/reference/items.json";
import uomSeed from "@/mock-data/reference/uoms.json";
import whSeed from "@/mock-data/reference/warehouses.json";
import type { Bom, ManufacturingSettings, OverheadRate, ProductionOrder, WorkCenter } from "@/lib/types/manufacturing";
import type { Batch } from "@/lib/types/inventory";
import type { Item, Uom, Warehouse } from "@/lib/types/reference";
import { pickBatches } from "./batches";
import { journalBalanced } from "./posting";
import { emptyOrder, releaseOrder, type ReleaseContext, type ReleaseMeta } from "./release";
import { availableQty, committed, expectedQty, needQty } from "./reservation";
import {
  correctIssue,
  correctReceipt,
  postIssue,
  postOtherReceipt,
  postReceipt,
  postReturn,
  receiptCorrectionBlocker,
  StockError,
  suggestIssue,
  suggestReceipt,
  type StockContext,
  type StockMeta,
  type StockWorld,
} from "./stock-docs";

const RAW = "wh-raw";
const PACK = "wh-pack";
const items = itemSeed as Item[];

let world: StockWorld;
let ctx: StockContext;
let rctx: ReleaseContext;
let seq = 0;
const counters: Record<string, number> = {};
const meta = (date = "2026-12-15"): StockMeta => ({
  date,
  at: `${date}T10:00:00`,
  by: "عمار الدليمي",
  newId: (p) => `${p}-${++seq}`,
  nextNumber: (k) => `${k}-${(counters[k] = (counters[k] ?? 0) + 1)}`,
});
const rmeta: ReleaseMeta = { date: "2026-12-14", at: "2026-12-14T09:00:00", by: "مصطفى العبيدي", newId: () => `po-sub`, nextNumber: () => "MO-2026-000002" };

function demoOrder(): ProductionOrder {
  return { ...emptyOrder("po-oj", "MO-2026-000001", "org-hq", rmeta), productItemId: "itm-oj250", bomId: "bom-oj250-1", qty: 1000, uomId: "uom-can", plannedStart: "2026-12-14", plannedEnd: "2026-12-16", receiptWarehouseId: "wh-fg" };
}

beforeEach(() => {
  seq = 0;
  for (const k of Object.keys(counters)) delete counters[k];
  world = {
    orders: [demoOrder()],
    balances: [
      { itemId: "itm-oconc", warehouseId: RAW, onHand: 50, avgCost: 8 },
      { itemId: "itm-orange", warehouseId: RAW, onHand: 250, avgCost: 3 },
      { itemId: "itm-orange-b", warehouseId: RAW, onHand: 400, avgCost: 2.6 },
      { itemId: "itm-sugar", warehouseId: RAW, onHand: 500, avgCost: 3 },
      { itemId: "itm-can", warehouseId: PACK, onHand: 5000, avgCost: 0.4 },
      { itemId: "itm-straw", warehouseId: PACK, onHand: 5000, avgCost: 0.05 },
      { itemId: "itm-batchlabel", warehouseId: PACK, onHand: 100, avgCost: 1 },
    ],
    layers: [{ id: "lay-open", itemId: "itm-oconc", warehouseId: RAW, date: "2026-11-30", qty: 50, originalQty: 50, unitCost: 8, sourceDocId: null }],
    batches: [],
    issues: [],
    receipts: [],
  };
  ctx = { items, uoms: uomSeed as Uom[], warehouses: whSeed as Warehouse[], boms: bomSeed as Bom[], settings: settingsSeed as ManufacturingSettings };
  rctx = { boms: ctx.boms, items, uoms: ctx.uoms, workCenters: wcSeed as WorkCenter[], rates: rateSeed as OverheadRate[], settings: ctx.settings, balances: world.balances, organizationId: "org-hq" };
  releaseOrder(world.orders, "po-oj", rctx, rmeta);
});

/** Operations confirmed in full before a receipt (the confirmation engine has its own tests). */
const confirmOps = (id: string) => {
  const o = world.orders.find((x) => x.id === id)!;
  for (const w of o.workOrders) w.actual.good = o.qty;
};

const parent = () => world.orders.find((o) => o.id === "po-oj")!;
const child = () => world.orders.find((o) => o.id === "po-sub")!;
const line = (o: ProductionOrder, itemId: string) => o.components.find((l) => l.itemId === itemId && !l.substituteForLineId)!;
const batch = (code: string) => ({ code, productionDate: "2026-12-15", expiryDate: "2027-06-15" });

/** ① – ③ of the walkthrough: the sub-order is issued and received. */
function runSubOrder() {
  const s = suggestIssue(world, ctx, "po-sub");
  postIssue(world, ctx, { orderId: "po-sub", date: "2026-12-14", lines: s.lines }, meta("2026-12-14"));
  confirmOps("po-sub");
  return postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-sub", "2026-12-14"), qty: 150 }, meta("2026-12-14"));
}

describe("goods issue (walkthrough §3.2 ①, §3.3 ⑤)", () => {
  it("sub-order: 250 original + 60 grade B for 50 (auto by availability) = 906.00", () => {
    const s = suggestIssue(world, ctx, "po-sub");
    expect(s.lines.map((l) => [l.itemId, l.qty, !!l.isSubstitute])).toEqual([
      ["itm-orange", 250, false],
      ["itm-orange-b", 60, true],
    ]);
    const { doc } = postIssue(world, ctx, { orderId: "po-sub", date: "2026-12-14", lines: s.lines }, meta("2026-12-14"));
    expect(doc.amount).toBe(906);
    expect(doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1145", 906, 0],
      ["1141", 0, 906],
    ]);
    const orange = line(child(), "itm-orange");
    expect([orange.issuedQty, orange.substitutedQty, orange.reservedQty, needQty(orange)]).toEqual([250, 50, 0, 0]);
    expect(child().components.find((l) => l.substituteForLineId)).toMatchObject({ itemId: "itm-orange-b", issuedQty: 60, plannedQty: 0 });
    expect(doc.lines[1].substituteForItemId).toBe("itm-orange");
    expect(child().status).toBe("in_progress");
  });

  it("main order: concentrate FIFO 50 × 8.00 + 150 × 7.24, sugar 21 within 5%, label 1 = 1,550.00", () => {
    runSubOrder();
    // The closing of the sub-order (module 8) adjusts its FIFO layer to 7.24.
    world.layers.find((l) => l.itemId === "itm-oconc" && l.sourceDocId)!.unitCost = 7.24;
    const lines = suggestIssue(world, ctx, "po-oj").lines.map((l) => (l.itemId === "itm-sugar" ? { ...l, qty: 21 } : l));
    expect(lines.map((l) => [l.itemId, l.qty])).toEqual([
      ["itm-oconc", 200],
      ["itm-sugar", 21],
      ["itm-batchlabel", 1],
    ]);
    const { doc } = postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines }, meta());
    expect(doc.lines.map((l) => l.amount)).toEqual([1486, 63, 1]);
    expect(doc.amount).toBe(1550);
    expect(parent().components.filter((l) => l.issueMethod === "manual").map((l) => l.reservedQty)).toEqual([0, 0, 0]);
    expect(parent().status).toBe("in_progress");
  });

  it("restricted policy: 21 kg of sugar passes, 21.1 is refused", () => {
    runSubOrder();
    const sugar = line(parent(), "itm-sugar");
    const draft = (qty: number) => ({ orderId: "po-oj", date: "2026-12-15", lines: [{ componentLineId: sugar.id, itemId: "itm-sugar", qty, uomId: sugar.uomId, warehouseId: RAW }] });
    expect(() => postIssue(world, ctx, draft(21.1), meta())).toThrow(StockError);
    expect(postIssue(world, ctx, draft(21), meta()).doc.amount).toBe(63);
  });

  it("flexible policy adds an unplanned line; restricted refuses it", () => {
    const unplanned = { orderId: "po-oj", date: "2026-12-15", lines: [{ componentLineId: null, itemId: "itm-straw", qty: 5, uomId: "uom-pc", warehouseId: PACK }] };
    line(parent(), "itm-straw").itemId = "itm-straw-x"; // make straw unplanned for this order
    expect(() => postIssue(world, ctx, unplanned, meta())).toThrow(/مرن/);
    parent().rules!.consumptionPolicy = "flexible";
    postIssue(world, ctx, unplanned, meta());
    expect(parent().components.find((l) => l.isUnplanned)).toMatchObject({ itemId: "itm-straw", plannedQty: 0, issuedQty: 5 });
  });

  it("refuses more than is free after the other orders' reservations (GI-1)", () => {
    const orange = line(child(), "itm-orange");
    const d = { orderId: "po-sub", date: "2026-12-14", lines: [{ componentLineId: orange.id, itemId: "itm-orange", qty: 260, uomId: orange.uomId, warehouseId: RAW }] };
    expect(() => postIssue(world, ctx, d, meta())).toThrow(/غير متوفرة/);
  });
});

describe("production receipt (GR-1 … GR-8)", () => {
  beforeEach(() => confirmOps("po-oj"));
  it("sub-order: 150 × 7.20 + 120 peel × 1.00 = 1,200.00, produced, parent line reserved 200/200", () => {
    const { doc, warnings } = runSubOrder();
    expect(doc.amount).toBe(1200);
    expect(doc.lines.map((l) => [l.role, l.itemId, l.qty, l.amount])).toEqual([
      ["product", "itm-oconc", 150, 1080],
      ["by_product", "itm-peel", 120, 120],
    ]);
    expect(warnings).toEqual([]);
    expect(child().status).toBe("produced");
    expect(line(parent(), "itm-oconc").reservedQty).toBe(200);
    expect(expectedQty(world.orders, items, "itm-oconc", RAW)).toBe(0);
    expect(world.layers.filter((l) => l.itemId === "itm-oconc").map((l) => [l.qty, l.unitCost])).toEqual([
      [50, 8],
      [150, 7.2],
    ]);
  });

  it("main order: 600 = 1,991.40, then 390 with \"last receipt\" = 1,294.41 → produced, expected released", () => {
    runSubOrder();
    postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines: suggestIssue(world, ctx, "po-oj").lines }, meta());
    const first = postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-oj", "2026-12-15"), qty: 600, batch: batch("B-1215"), isLastReceipt: false }, meta());
    expect(first.doc.amount).toBe(1991.4);
    expect(first.doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1142", 1991.4, 0],
      ["1145", 0, 1991.4],
    ]);
    expect(expectedQty(world.orders, items, "itm-oj250", "wh-fg")).toBe(400);
    expect(world.batches.find((b) => b.code === "B-1215")!.qty).toBe(600);
    const last = postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-oj", "2026-12-16"), qty: 390, batch: batch("B-1215"), isLastReceipt: true }, meta("2026-12-16"));
    expect(last.doc.amount).toBe(1294.41);
    expect([parent().status, parent().receivedQty, expectedQty(world.orders, items, "itm-oj250", "wh-fg")]).toEqual(["produced", 990, 0]);
    expect(parent().components.every((l) => l.reservedQty === 0)).toBe(true);
  });

  it("over-production and batch dates are checked", () => {
    runSubOrder();
    const base = suggestReceipt(world, ctx, "po-oj", "2026-12-15");
    expect(() => postReceipt(world, ctx, { ...base, qty: 1021, batch: batch("B-1") }, meta())).toThrow(/1020/);
    postReceipt(world, ctx, { ...base, qty: 100, batch: batch("B-1"), isLastReceipt: false }, meta());
    expect(() => postReceipt(world, ctx, { ...base, qty: 100, batch: { ...batch("B-1"), expiryDate: "2027-07-01" }, isLastReceipt: false }, meta())).toThrow(/بتواريخ/);
  });

  it("GR-6: backflush of lines without an operation is issued with the receipt, and a shortage refuses it (GI-10)", () => {
    runSubOrder();
    const can = line(parent(), "itm-can");
    can.bomOperationSeq = null;
    const r = postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-oj", "2026-12-15"), qty: 500, batch: batch("B-2"), isLastReceipt: false }, meta());
    const bf = world.issues.find((g) => g.id === r.doc.backflushIssueId)!;
    expect([bf.source, bf.triggeredBy, bf.lines[0].qty, bf.amount]).toEqual(["backflush", r.doc.number, 505, 202]);
    world.balances.find((b) => b.itemId === "itm-can")!.onHand = 300; // 404 more are due at 900
    expect(() => postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-oj", "2026-12-15"), qty: 400, batch: batch("B-2"), isLastReceipt: false }, meta())).toThrow(/Backflush/);
  });
});

describe("return and corrections (RT, CR)", () => {
  it("returns 1 kg of sugar at the original issue cost 3.00; issued net 20", () => {
    runSubOrder();
    const lines = suggestIssue(world, ctx, "po-oj").lines.map((l) => (l.itemId === "itm-sugar" ? { ...l, qty: 21 } : l));
    postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines }, meta());
    const sugar = line(parent(), "itm-sugar");
    expect(() => postReturn(world, ctx, { orderId: "po-oj", date: "2026-12-16", lines: [{ componentLineId: sugar.id, qty: 22 }] }, meta())).toThrow(/صافي المصروف/);
    const { doc } = postReturn(world, ctx, { orderId: "po-oj", date: "2026-12-16", lines: [{ componentLineId: sugar.id, qty: 1 }] }, meta("2026-12-16"));
    expect(doc.amount).toBe(3);
    expect(doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1141", 3, 0],
      ["1145", 0, 3],
    ]);
    expect(sugar.issuedQty - sugar.returnedQty).toBe(20);
  });

  it("correcting an issue restores stock, FIFO layers, reservations and the order status", () => {
    runSubOrder();
    const { doc } = postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines: suggestIssue(world, ctx, "po-oj").lines }, meta());
    const c = correctIssue(world, ctx, doc.id, meta());
    expect([c.doc.isCorrection, c.doc.correctsId, doc.correctedById]).toEqual([true, doc.id, c.doc.id]);
    expect(journalBalanced(c.doc.journal)).toBe(true);
    expect(c.doc.journal.lines[0]).toMatchObject({ account: "1145", debit: 0, credit: doc.amount });
    expect(world.layers.filter((l) => l.itemId === "itm-oconc").map((l) => l.qty)).toEqual([50, 150]);
    expect(parent().components.filter((l) => l.issueMethod === "manual").map((l) => [l.issuedQty, l.reservedQty])).toEqual([
      [0, 200],
      [0, 20],
      [0, 1],
    ]);
    expect(parent().status).toBe("released");
    expect(() => correctIssue(world, ctx, doc.id, meta())).toThrow(/مُصحَّح/);
  });

  it("correcting a sub-order receipt takes the stock and the parent's reservation back", () => {
    const r = runSubOrder();
    expect(receiptCorrectionBlocker(world, ctx, r.doc.id)).toBeNull();
    correctReceipt(world, ctx, r.doc.id, meta());
    expect([child().status, child().receivedQty]).toEqual(["in_progress", 0]);
    expect(line(parent(), "itm-oconc").reservedQty).toBe(50);
    expect(committed(world.orders, "itm-oconc", RAW)).toBeLessThanOrEqual(50);
    expect(expectedQty(world.orders, items, "itm-oconc", RAW)).toBe(150);
  });

  it("a receipt whose stock was issued since cannot be corrected", () => {
    const r = runSubOrder();
    postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines: suggestIssue(world, ctx, "po-oj").lines }, meta());
    expect(receiptCorrectionBlocker(world, ctx, r.doc.id)).toMatch(/لا يمكن العكس|غير كافٍ/);
  });
});

describe("other receipt and batches", () => {
  it("a purchase receipt feeds the waiting orders (RS-1)", () => {
    const orange = line(child(), "itm-orange");
    expect(orange.reservedQty).toBe(250);
    const r = postOtherReceipt(world, ctx, { date: "2026-12-15", sourceRef: "PO-2026-000155", lines: [{ itemId: "itm-orange", qty: 100, warehouseId: RAW, unitCost: 3.2, batch: null }] }, meta());
    expect(r.moves).toEqual([{ orderId: "po-sub", lineId: orange.id, itemId: "itm-orange", qty: 50 }]);
    expect(r.doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1141", 320, 0],
      ["2110", 0, 320],
    ]);
    expect(world.balances.find((b) => b.itemId === "itm-orange")!.avgCost).toBeCloseTo((250 * 3 + 320) / 350, 6);
    expect(availableQty(world.balances, world.orders, "itm-orange", RAW)).toBe(50);
  });

  it("FEFO skips expired and locked batches; a pinned batch is the only source", () => {
    const apple = items.find((i) => i.id === "itm-apple")!;
    const mk = (id: string, expiry: string, qty: number, status: Batch["status"] = "available"): Batch => ({ id, code: id, itemId: apple.id, warehouseId: "wh-cold", qty, productionDate: "2026-11-01", expiryDate: expiry, receivedAt: "2026-11-02", status, sourceDocId: null });
    const batches = [mk("A", "2026-12-10", 100), mk("B", "2027-01-10", 100), mk("C", "2026-12-31", 60), mk("D", "2026-12-20", 100, "locked")];
    expect(pickBatches(batches, [], apple, "wh-cold", 100, { date: "2026-12-15" }).uses).toEqual([
      { batchId: "C", qty: 60 },
      { batchId: "B", qty: 40 },
    ]);
    expect(pickBatches(batches, [], apple, "wh-cold", 100, { date: "2026-12-15", pinnedBatchId: "B" })).toEqual({ uses: [{ batchId: "B", qty: 100 }], short: 0 });
  });
});
