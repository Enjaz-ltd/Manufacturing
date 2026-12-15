import { beforeEach, describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import rateSeed from "@/mock-data/manufacturing/overhead-rates.json";
import settingsSeed from "@/mock-data/manufacturing/settings.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import itemSeed from "@/mock-data/reference/items.json";
import uomSeed from "@/mock-data/reference/uoms.json";
import type { Bom, ManufacturingSettings, OverheadRate, ProductionOrder, WorkCenter } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import type { Item, Uom } from "@/lib/types/reference";
import { emptyOrder, releaseOrder, semiLines, buildSnapshot, type ReleaseContext, type ReleaseMeta } from "./release";
import { autoReserve, availableQty, expectedQty, lineShortage, orderAvailability, previewUnreserve, reserveAgain, unreserveOrder } from "./reservation";

const W = "wh-raw";
const balances = (): InventoryBalance[] => [
  { itemId: "itm-oconc", warehouseId: W, onHand: 50, avgCost: 8 },
  { itemId: "itm-orange", warehouseId: W, onHand: 250, avgCost: 3 },
  { itemId: "itm-orange-b", warehouseId: W, onHand: 400, avgCost: 2.6 },
  { itemId: "itm-sugar", warehouseId: W, onHand: 500, avgCost: 3 },
  { itemId: "itm-can", warehouseId: "wh-pack", onHand: 5000, avgCost: 0.4 },
  { itemId: "itm-straw", warehouseId: "wh-pack", onHand: 5000, avgCost: 0.05 },
  { itemId: "itm-batchlabel", warehouseId: "wh-pack", onHand: 100, avgCost: 1 },
];

let ctx: ReleaseContext;
let orders: ProductionOrder[];
let seq = 0;
const meta: ReleaseMeta = { date: "2026-12-14", at: "2026-12-14T09:00:00", by: "مصطفى العبيدي", newId: () => `po-t${++seq}`, nextNumber: () => `MO-2026-${String(seq).padStart(6, "0")}` };

function draft(id: string, extra: Partial<ProductionOrder> = {}): ProductionOrder {
  return { ...emptyOrder(id, id.toUpperCase(), "org-hq", meta), productItemId: "itm-oj250", bomId: "bom-oj250-1", qty: 1000, uomId: "uom-can", plannedStart: "2026-12-14", plannedEnd: "2026-12-16", receiptWarehouseId: "wh-fg", ...extra };
}

beforeEach(() => {
  seq = 100;
  ctx = {
    boms: bomSeed as Bom[],
    items: itemSeed as Item[],
    uoms: uomSeed as Uom[],
    workCenters: wcSeed as WorkCenter[],
    rates: rateSeed as OverheadRate[],
    settings: settingsSeed as ManufacturingSettings,
    balances: balances(),
    organizationId: "org-hq",
  };
  orders = [draft("po-oj")];
});

const line = (o: ProductionOrder, itemId: string) => o.components.find((l) => l.itemId === itemId)!;

describe("release (walkthrough §3.1)", () => {
  it("explodes quantities and the phantom pack kit", () => {
    const snap = buildSnapshot(orders[0], ctx.boms.find((b) => b.id === "bom-oj250-1")!, ctx);
    expect(snap.components.map((l) => [l.itemId, l.plannedQty, l.fromPhantom.join(">")])).toEqual([
      ["itm-oconc", 200, ""],
      ["itm-sugar", 20, ""],
      ["itm-can", 1010, "BOM-PK-01"],
      ["itm-straw", 1000, "BOM-PK-01"],
      ["itm-batchlabel", 1, ""],
    ]);
    expect(snap.components.find((l) => l.itemId === "itm-can")!.issueMethod).toBe("backflush");
  });

  it("release dialog suggests a 150 L sub-order for the concentrate", () => {
    const snap = buildSnapshot(orders[0], ctx.boms.find((b) => b.id === "bom-oj250-1")!, ctx);
    expect(semiLines(snap, orders, ctx).map((s) => [s.itemId, s.required, s.available, s.suggested])).toEqual([["itm-oconc", 200, 50, 150]]);
  });

  it("planned cost 3,319.00 / 3.319, work orders 5h + 1h wait and 3h", () => {
    const created = releaseOrder(orders, "po-oj", ctx, meta);
    const o = orders[0];
    expect(o.status).toBe("released");
    const t = o.plannedCost!.totals;
    expect([t.materials, t.labor, t.machine, t.overhead, t.total]).toEqual([2115, 440, 560, 204, 3319]);
    expect(o.plannedCost!.unitCost).toBe(3.319);
    expect(Object.fromEntries(o.plannedCost!.overheadLines.map((l) => [l.code, l.amount]))).toEqual({ "OH-ELEC": 160, "OH-ADMIN": 44 });
    expect(o.workOrders.map((w) => [w.seq, w.plannedRunH, w.plannedWaitH, w.plannedMachineH, w.workers, w.status])).toEqual([
      [10, 5, 1, 5, 1, "ready"],
      [20, 3, 0, 3, 4, "waiting"],
    ]);
    expect(created).toHaveLength(1);
  });

  it("sub-order: 150 L released, receipt م-خام, 1,200 total, 7.20 per litre, peel 1.00", () => {
    const [childId] = releaseOrder(orders, "po-oj", ctx, meta);
    const c = orders.find((o) => o.id === childId)!;
    expect([c.status, c.qty, c.receiptWarehouseId, c.source, c.parentOrderId, c.plannedEnd]).toEqual(["released", 150, W, "parent_order", "po-oj", "2026-12-14"]);
    expect(c.plannedCost!.totals.total).toBe(1200);
    expect(c.plannedCost!.unitCost).toBe(7.2);
    expect(c.plannedCost!.byProducts[0]).toMatchObject({ itemId: "itm-peel", qty: 120, amount: 120, unitCost: 1 });
    expect(c.workOrders[0]).toMatchObject({ plannedRunH: 1.5, plannedMachineH: 1.5, workers: 2 });
  });

  it("reservation and availability: parent partial (not ready), sub-order available by substitute", () => {
    const [childId] = releaseOrder(orders, "po-oj", ctx, meta);
    const o = orders[0];
    expect(o.components.map((l) => l.reservedQty)).toEqual([50, 20, 1010, 1000, 1]);
    const av = orderAvailability(o, orders, ctx.balances);
    expect(av.lines[line(o, "itm-oconc").id]).toBe("partial");
    expect(av.ready).toBe(false);
    const c = orders.find((x) => x.id === childId)!;
    expect(line(c, "itm-orange").reservedQty).toBe(250);
    expect(orderAvailability(c, orders, ctx.balances)).toMatchObject({ overall: "available_substitute", ready: true });
    // PO-10 expected receipts
    expect(expectedQty(orders, ctx.items, "itm-oj250", "wh-fg")).toBe(1000);
    expect(expectedQty(orders, ctx.items, "itm-oconc", W)).toBe(150);
    // PO-16: the sub-order covers the shortage
    expect(lineShortage(o, line(o, "itm-oconc"), orders, ctx.items)).toBe(0);
  });

  it("sub-order quantity 0 → no sub-order; the full requirement → nothing from stock", () => {
    releaseOrder(orders, "po-oj", ctx, meta, { "po-oj-c1": 0 });
    expect(orders).toHaveLength(1);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(50);
    expect(lineShortage(orders[0], line(orders[0], "itm-oconc"), orders, ctx.items)).toBe(150);

    orders = [draft("po-oj")];
    releaseOrder(orders, "po-oj", ctx, meta, { "po-oj-c1": 200 });
    expect(orders.find((o) => o.parentOrderId)!.qty).toBe(200);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(0);
  });
});

describe("reservation after release (RS-1…RS-7)", () => {
  it("stock entry: parent line first (RS-2), then priority → start → release", () => {
    orders = [draft("a", { plannedStart: "2026-12-20", plannedEnd: "2026-12-21" }), draft("b", { priority: "urgent", plannedStart: "2026-12-22", plannedEnd: "2026-12-23" })];
    releaseOrder(orders, "a", ctx, meta, { "a-c1": 0 });
    releaseOrder(orders, "b", ctx, meta, { "b-c1": 0 });
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(50);
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(0);
    ctx.balances.find((b) => b.itemId === "itm-oconc")!.onHand += 300;
    autoReserve(orders, ctx.balances, "itm-oconc", W);
    // urgent b gets its 200 first, a gets the remaining 100
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(200);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(150);

    ctx.balances.find((b) => b.itemId === "itm-oconc")!.onHand += 30;
    autoReserve(orders, ctx.balances, "itm-oconc", W, line(orders[0], "itm-oconc").id);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(180);
  });

  it("unreserve frees stock to the urgent order; reserve takes what is available now", () => {
    orders = [draft("old", { plannedStart: "2026-12-10" }), draft("urg", { priority: "urgent" })];
    releaseOrder(orders, "old", ctx, meta, { "old-c1": 0 });
    releaseOrder(orders, "urg", ctx, meta, { "urg-c1": 0 });
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(0);
    expect(previewUnreserve(orders, ctx.balances, "old").find((m) => m.itemId === "itm-oconc")).toMatchObject({ orderId: "urg", qty: 50 });
    unreserveOrder(orders, ctx.balances, "old", { user: "x", at: "t" });
    expect(orders[0].noReservation).toBe(true);
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(50);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(0);
    // no-reservation orders stay out of automatic reservation
    ctx.balances.find((b) => b.itemId === "itm-oconc")!.onHand += 500;
    autoReserve(orders, ctx.balances, "itm-oconc", W);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(0);
    reserveAgain(orders, ctx.balances, "old");
    expect(orders[0].noReservation).toBe(false);
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(200);
    expect(availableQty(ctx.balances, orders, "itm-oconc", W)).toBe(150);
  });
});

describe("releaseReservations (RS-5)", () => {
  it("frees the order's stock to waiting orders, not back to itself", async () => {
    const { releaseReservations } = await import("./reservation");
    orders = [draft("a"), draft("b", { plannedStart: "2026-12-20", plannedEnd: "2026-12-21" })];
    releaseOrder(orders, "a", ctx, meta, { "a-c1": 0 });
    releaseOrder(orders, "b", ctx, meta, { "b-c1": 0 });
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(0);
    releaseReservations(orders, ctx.balances, "a");
    expect(line(orders[0], "itm-oconc").reservedQty).toBe(0);
    expect(line(orders[1], "itm-oconc").reservedQty).toBe(50);
  });
});

describe("cancel (PO-14, PO-15) and shortage sub-order (PO-16)", () => {
  it("cancels the order and its sub-orders not started, frees reservations and expected receipts", async () => {
    const { cancelOrder, cancelBlocker } = await import("./orders");
    const [childId] = releaseOrder(orders, "po-oj", ctx, meta);
    expect(cancelBlocker(orders[0])).toBeNull();
    const r = cancelOrder(orders, ctx.balances, "po-oj", "2026-12-15T10:00:00");
    expect(r).toEqual({ cancelled: ["po-oj", childId], detached: [] });
    expect(orders.every((o) => o.status === "cancelled")).toBe(true);
    expect(orders.flatMap((o) => o.components).every((l) => l.reservedQty === 0)).toBe(true);
    expect(expectedQty(orders, ctx.items, "itm-oj250", "wh-fg")).toBe(0);
    expect(availableQty(ctx.balances, orders, "itm-oconc", W)).toBe(50);
  });

  it("a started sub-order is kept and detached; an order with movements cannot be cancelled", async () => {
    const { cancelOrder, cancelBlocker, ORDER_MSG } = await import("./orders");
    const [childId] = releaseOrder(orders, "po-oj", ctx, meta);
    const child = orders.find((o) => o.id === childId)!;
    child.components[0].issuedQty = 250;
    child.status = "in_progress";
    expect(cancelBlocker(child)).toBe(ORDER_MSG.hasMovements);
    expect(cancelOrder(orders, ctx.balances, "po-oj", "t")).toEqual({ cancelled: ["po-oj"], detached: [childId] });
    expect([child.status, child.parentOrderId]).toEqual(["in_progress", null]);
  });

  it("shortage after release: suggests remaining − reserved − open sub-orders, creates a released sub-order", async () => {
    const { createSubOrder } = await import("./release");
    releaseOrder(orders, "po-oj", ctx, meta, { "po-oj-c1": 0 });
    const l = line(orders[0], "itm-oconc");
    expect(lineShortage(orders[0], l, orders, ctx.items)).toBe(150);
    const [id] = createSubOrder(orders, "po-oj", l.id, 150, ctx, meta);
    expect(orders.find((o) => o.id === id)).toMatchObject({ status: "released", qty: 150, parentComponentLineId: l.id, receiptWarehouseId: W });
    expect(lineShortage(orders[0], l, orders, ctx.items)).toBe(0);
  });
});
