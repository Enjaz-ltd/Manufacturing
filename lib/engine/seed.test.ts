import { describe, expect, it } from "vitest";
import orderSeed from "@/mock-data/manufacturing/production-orders.json";
import balanceSeed from "@/mock-data/inventory/balances.json";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import { availableQty, committed, isOpen, onHand } from "./reservation";

const orders = orderSeed as ProductionOrder[];
const balances = balanceSeed as InventoryBalance[];

describe("production-order seed (scripts/seed.ts)", () => {
  it("reservations never exceed stock, and only open orders reserve", () => {
    for (const b of balances) expect(committed(orders, b.itemId, b.warehouseId)).toBeLessThanOrEqual(b.onHand + 1e-6);
    for (const o of orders) if (!isOpen(o)) expect(o.components.every((l) => l.reservedQty === 0)).toBe(true);
    for (const o of orders) for (const l of o.components) expect(onHand(balances, l.itemId, l.issueWarehouseId) >= 0).toBe(true);
  });

  it("leaves the walkthrough stock free for the demo draft (§2.3)", () => {
    const demo = orders.find((o) => o.id === "po-demo")!;
    expect([demo.status, demo.qty, demo.bomId]).toEqual(["draft", 1000, "bom-oj250-1"]);
    expect(availableQty(balances, orders, "itm-oconc", "wh-raw")).toBe(50);
    expect(availableQty(balances, orders, "itm-orange", "wh-raw")).toBe(250);
    expect(availableQty(balances, orders, "itm-orange-b", "wh-raw")).toBe(400);
  });

  it("covers every status, sub-orders, no-reservation, urgent and cancelled orders", () => {
    const statuses = new Set(orders.map((o) => o.status));
    expect([...statuses].sort()).toEqual(["cancelled", "closed", "draft", "in_progress", "produced", "released"]);
    expect(orders.some((o) => o.parentOrderId)).toBe(true);
    expect(orders.some((o) => o.noReservation)).toBe(true);
    expect(orders.some((o) => o.priority === "urgent" && isOpen(o))).toBe(true);
    expect(new Set(orders.map((o) => o.number)).size).toBe(orders.length);
  });
});

describe("inventory seed (scripts/seed.ts)", async () => {
  const batches = (await import("@/mock-data/inventory/batches.json")).default as unknown as import("@/lib/types/inventory").Batch[];
  const layers = (await import("@/mock-data/inventory/cost-layers.json")).default as unknown as import("@/lib/types/inventory").CostLayer[];
  const issues = (await import("@/mock-data/inventory/goods-issues.json")).default as unknown as import("@/lib/types/inventory").GoodsIssue[];
  const receipts = (await import("@/mock-data/inventory/goods-receipts.json")).default as unknown as import("@/lib/types/inventory").GoodsReceipt[];
  const items = (await import("@/mock-data/reference/items.json")).default as unknown as import("@/lib/types/reference").Item[];
  const { journalBalanced } = await import("./posting");
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

  it("batches and FIFO layers add up to the balances", () => {
    for (const b of balances) {
      const item = items.find((i) => i.id === b.itemId)!;
      const of = <T extends { itemId: string; warehouseId: string; qty: number }>(xs: T[]) => xs.filter((x) => x.itemId === b.itemId && x.warehouseId === b.warehouseId).reduce((s, x) => s + x.qty, 0);
      if (item.tracking === "batch") near(of(batches), b.onHand);
      if (item.costMethod === "fifo") near(of(layers), b.onHand);
      expect(b.onHand).toBeGreaterThanOrEqual(0);
    }
  });

  it("order lines agree with the posted documents, and every entry balances", () => {
    for (const o of orders)
      for (const l of o.components) {
        const issued = issues.filter((g) => g.productionOrderId === o.id).flatMap((g) => g.lines.filter((x) => x.componentLineId === l.id).map((x) => (g.isCorrection ? -x.qty : x.qty)));
        near(issued.reduce((s, q) => s + q, 0), l.issuedQty);
      }
    for (const o of orders) {
      const got = receipts.filter((r) => r.productionOrderId === o.id && r.kind === "production_receipt").flatMap((r) => r.lines.filter((x) => x.role === "product").map((x) => (r.isCorrection ? -x.qty : x.qty)));
      near(got.reduce((s, q) => s + q, 0), o.receivedQty);
    }
    for (const d of [...issues, ...receipts]) expect(journalBalanced(d.journal)).toBe(true);
  });

  it("covers manual and backflush issues, a return, a purchase receipt and a correction", () => {
    expect(new Set(issues.map((g) => g.source))).toEqual(new Set(["manual", "backflush"]));
    expect(new Set(receipts.map((r) => r.kind))).toEqual(new Set(["production_receipt", "component_return", "other_receipt"]));
    expect(issues.some((g) => g.isCorrection)).toBe(true);
    expect(batches.some((b) => b.status === "locked") && batches.some((b) => b.expiryDate && b.expiryDate < "2026-12-15")).toBe(true);
  });

  it("only the walkthrough's 50 L of concentrate at 8.00 remain in م-خام", () => {
    expect(layers.filter((l) => l.itemId === "itm-oconc" && l.qty > 0).map((l) => [l.qty, l.unitCost])).toEqual([[50, 8]]);
    expect(balances.find((b) => b.itemId === "itm-oconc" && b.warehouseId === "wh-raw")!.avgCost).toBe(8);
  });
});
