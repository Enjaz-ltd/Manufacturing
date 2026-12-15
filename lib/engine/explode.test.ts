import { describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import itemSeed from "@/mock-data/reference/items.json";
import uomSeed from "@/mock-data/reference/uoms.json";
import type { Bom, WorkCenter } from "@/lib/types/manufacturing";
import type { Item, Uom } from "@/lib/types/reference";
import { estimateBomCost } from "./bom-cost";
import { BomCycleError, bomTree, componentKind, explodeBom, findCycle, roundUp } from "./explode";

const boms = bomSeed as Bom[];
const items = itemSeed as Item[];
const uoms = uomSeed as Uom[];
const workCenters = wcSeed as WorkCenter[];
const ctx = { boms, items, uoms, workCenters };
const bom = (id: string) => structuredClone(boms.find((b) => b.id === id)!);
const qtyOf = (lines: { itemId: string; qty: number }[]) => Object.fromEntries(lines.map((l) => [l.itemId, l.qty]));

describe("explodeBom (PO-1…PO-4)", () => {
  it("walkthrough §3.1: 1000 cans of juice", () => {
    const ex = explodeBom(bom("bom-oj250-1"), 1000, ctx);
    expect(ex.plannedQty).toBe(1000);
    expect(ex.factor).toBe(10);
    expect(qtyOf(ex.lines)).toEqual({ "itm-oconc": 200, "itm-sugar": 20, "itm-can": 1010, "itm-straw": 1000, "itm-batchlabel": 1 });
  });

  it("phantom lines inherit the phantom line's operation and issue method, and are marked", () => {
    const ex = explodeBom(bom("bom-oj250-1"), 1000, ctx);
    const can = ex.lines.find((l) => l.itemId === "itm-can")!;
    expect(can.bomOperationSeq).toBe(20);
    expect(can.issueMethod).toBe("backflush");
    expect(can.fromPhantom).toEqual(["BOM-PK-01"]);
    expect(ex.lines.find((l) => l.itemId === "itm-batchlabel")!.fromPhantom).toEqual([]);
  });

  it("product scrap raises the planned quantity (1000 at 3% → materials for 1030)", () => {
    const b = bom("bom-oj250-1");
    b.productScrapPct = 3;
    const ex = explodeBom(b, 1000, ctx);
    expect(ex.plannedQty).toBe(1030);
    expect(qtyOf(ex.lines)["itm-oconc"]).toBe(206);
    expect(qtyOf(ex.lines)["itm-batchlabel"]).toBe(1); // fixed
  });

  it("converts the order unit to the BOM unit (cartons of 24 → cans)", () => {
    const ex = explodeBom(bom("bom-oj250-1"), 10, ctx, "uom-carton");
    expect(ex.plannedQty).toBe(240);
    expect(qtyOf(ex.lines)["itm-can"]).toBe(243); // 240 × 1.01 = 242.4 → rounded up to whole cans
  });

  it("multi-level phantom explodes down to raw materials", () => {
    const ex = explodeBom(bom("bom-aj1l-1"), 100, ctx);
    const q = qtyOf(ex.lines);
    expect(q["itm-pet1l"]).toBe(101); // 100.5 → 101 (whole pieces)
    expect(q["itm-cap"]).toBe(101);
    expect(q["itm-batchlabel"]).toBe(1);
    expect(ex.lines.find((l) => l.itemId === "itm-pet1l")!.fromPhantom).toEqual(["BOM-PT-PACK", "BOM-PT-KIT"]);
    expect(ex.lines.some((l) => l.itemId === "itm-petpack" || l.itemId === "itm-petkit")).toBe(false);
  });

  it("concentrate sub-order: 150 L → 300 kg oranges", () => {
    expect(qtyOf(explodeBom(bom("bom-oconc-1"), 150, ctx).lines)).toEqual({ "itm-orange": 300 });
  });

  it("rounds up to the unit precision", () => {
    expect(roundUp(242.4, 1)).toBe(243);
    expect(roundUp(20.0004, 0.001)).toBe(20.001);
    expect(roundUp(20, 0.001)).toBe(20);
  });
});

describe("cycles (BOM-1)", () => {
  it("rejects the product as its own component", () => {
    const b = bom("bom-oj250-1");
    b.components.push({ ...b.components[0], id: "x", itemId: "itm-oj250" });
    expect(findCycle(b, boms)).toEqual(["itm-oj250", "itm-oj250"]);
  });

  it("finds cycles through other BOMs and substitutes", () => {
    const conc = bom("bom-oconc-1");
    conc.components[0].substitutes.push({ itemId: "itm-oj250", equivalentQty: 1, uomId: "uom-can", priority: 2, notes: "" });
    const all = boms.map((b) => (b.id === conc.id ? conc : b));
    expect(findCycle(conc, all)).toEqual(["itm-oconc", "itm-oj250", "itm-oconc"]);
    expect(() => explodeBom(conc, 100, { ...ctx, boms: all })).toThrow(BomCycleError);
  });

  it("seed data has no cycles", () => {
    for (const b of boms) expect(findCycle(b, boms)).toBeNull();
  });
});

describe("estimateBomCost", () => {
  it("walkthrough PO-12: 1000 cans at current costs → 2,115 materials, 440 labor, 560 machines", () => {
    const c = estimateBomCost(bom("bom-oj250-1"), ctx, { qty: 1000, mode: "current" });
    expect(c.totals.materials).toBe(2115);
    expect(c.totals.laborAll).toBe(440);
    expect(c.totals.machineAll).toBe(560);
  });

  it("concentrate: 100 L base → 800 gross, peel 10% share, 7.20 per litre", () => {
    const c = estimateBomCost(bom("bom-oconc-1"), ctx);
    expect(c.totals.gross).toBe(800);
    expect(c.totals.byProducts).toBe(80);
    expect(c.unitCost).toBe(7.2);
  });

  it("concentrate sub-order 150 L: 900 materials + 250 resources (overhead is added on the order)", () => {
    const c = estimateBomCost(bom("bom-oconc-1"), ctx, { qty: 150 });
    expect(c.totals.materials).toBe(900);
    expect(c.totals.laborAll + c.totals.machineAll).toBe(250);
  });

  it("rolls semi-finished costs up from their own BOM", () => {
    const c = estimateBomCost(bom("bom-oj250-1"), ctx);
    const conc = c.materials.find((m) => m.itemId === "itm-oconc")!;
    expect(conc.source).toBe("rollup");
    expect(conc.unitCost).toBe(7.2);
    // 20 L × 7.20 + 2 kg × 3 + 101 cans × 0.40 + 100 straws × 0.05 + 1 label
    expect(c.totals.materials).toBe(144 + 6 + 40.4 + 5 + 1);
  });
});

describe("tree and kinds", () => {
  it("derives kinds from the default active BOM", () => {
    expect(componentKind(ctx, "itm-oconc")).toBe("semi");
    expect(componentKind(ctx, "itm-packkit")).toBe("phantom");
    expect(componentKind(ctx, "itm-orange")).toBe("raw");
  });

  it("expands semi-finished and phantom children with scaled quantities", () => {
    const tree = bomTree(bom("bom-oj250-1"), ctx);
    const conc = tree.find((n) => n.itemId === "itm-oconc")!;
    expect(conc.children.map((n) => [n.itemId, n.qty])).toEqual([["itm-orange", 40]]);
    const kit = tree.find((n) => n.itemId === "itm-packkit")!;
    expect(kit.children.map((n) => [n.itemId, n.qty])).toEqual([["itm-can", 101], ["itm-straw", 100]]);
  });
});
