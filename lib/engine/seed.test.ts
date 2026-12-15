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
