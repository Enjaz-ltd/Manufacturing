import { beforeEach, describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import rateSeed from "@/mock-data/manufacturing/overhead-rates.json";
import settingsSeed from "@/mock-data/manufacturing/settings.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import empSeed from "@/mock-data/reference/employees.json";
import itemSeed from "@/mock-data/reference/items.json";
import periodSeed from "@/mock-data/reference/periods.json";
import qfSeed from "@/mock-data/reference/quality-forms.json";
import uomSeed from "@/mock-data/reference/uoms.json";
import whSeed from "@/mock-data/reference/warehouses.json";
import type { Bom, ManufacturingSettings, OverheadRate, ProductionOrder, VarianceCategory, WorkCenter } from "@/lib/types/manufacturing";
import type { Employee, FiscalPeriod, Item, QualityForm, Uom, Warehouse } from "@/lib/types/reference";
import { closingKpis } from "./closing-kpis";
import { CLOSE_MSG, closeOrder, liveClosing, orderWip, previewClose, reopenBlocker, reopenOrder, type ClosingContext, type ClosingWorld } from "./closing";
import { postConfirmation, suggestConfirmation, type ConfirmationDraft } from "./confirmation";
import { journalBalanced } from "./posting";
import { emptyOrder, releaseOrder, type ReleaseContext, type ReleaseMeta } from "./release";
import { postIssue, postReceipt, postReturn, StockError, suggestIssue, suggestReceipt, type StockMeta } from "./stock-docs";

const RAW = "wh-raw";
const PACK = "wh-pack";
const items = itemSeed as Item[];
let world: ClosingWorld;
let ctx: ClosingContext;
let seq = 0;
let tick = 0;
const counters: Record<string, number> = {};
const meta = (date: string): StockMeta => ({
  date,
  at: `${date}T10:${String(Math.floor(++tick / 60) % 60).padStart(2, "0")}:${String(tick % 60).padStart(2, "0")}`,
  by: "زينب الربيعي",
  newId: (p) => `${p}-${++seq}`,
  nextNumber: (k) => `${k}-${(counters[k] = (counters[k] ?? 0) + 1)}`,
});
const rmeta: ReleaseMeta = { date: "2026-12-14", at: "2026-12-14T09:00:00", by: "مصطفى العبيدي", newId: () => "po-sub", nextNumber: () => "MO-2026-000002" };

beforeEach(() => {
  seq = 0;
  tick = 0;
  for (const k of Object.keys(counters)) delete counters[k];
  const demo: ProductionOrder = {
    ...emptyOrder("po-oj", "MO-2026-000001", "org-hq", rmeta),
    productItemId: "itm-oj250",
    bomId: "bom-oj250-1",
    qty: 1000,
    uomId: "uom-can",
    plannedStart: "2026-12-14",
    plannedEnd: "2026-12-16",
    receiptWarehouseId: "wh-fg",
  };
  world = {
    orders: [demo],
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
    confirmations: [],
    closings: [],
  };
  const workCenters = structuredClone(wcSeed) as WorkCenter[];
  ctx = {
    items,
    uoms: uomSeed as Uom[],
    warehouses: whSeed as Warehouse[],
    boms: bomSeed as Bom[],
    settings: settingsSeed as ManufacturingSettings,
    workCenters,
    employees: empSeed as Employee[],
    qualityForms: qfSeed as QualityForm[],
    periods: structuredClone(periodSeed) as FiscalPeriod[],
    rates: rateSeed as OverheadRate[],
    sales: [{ id: "sale-1", number: "SI-2026-000412", date: "2026-12-15", customer: "أسواق المنصور", itemId: "itm-oj250", batchCode: "B-1215", qty: 300, unitCost: 3.319, amount: 995.7 }],
    organizationId: "org-hq",
    defaultCostCenterId: "cc-plant",
  };
  const rctx: ReleaseContext = { boms: ctx.boms, items, uoms: ctx.uoms, workCenters, rates: ctx.rates, settings: ctx.settings, balances: world.balances, organizationId: "org-hq" };
  releaseOrder(world.orders, "po-oj", rctx, rmeta);
});

const parent = () => world.orders.find((o) => o.id === "po-oj")!;
const child = () => world.orders.find((o) => o.id === "po-sub")!;
const hours = (ids: string[], h: number) => ids.map((employeeId) => ({ employeeId, hours: h }));
const confirm = (o: ProductionOrder, s: number, date: string, patch: Partial<ConfirmationDraft>) =>
  postConfirmation(world, ctx, { ...suggestConfirmation(world, ctx, o.id, s, date), ...patch }, meta(date));
const amountOf = (cat: VarianceCategory, c = liveClosing(world, "po-oj")!) => c.variances.find((v) => v.category === cat)!.amount;
const wip1145 = () =>
  Math.round(
    [...world.issues, ...world.receipts, ...world.confirmations, ...world.closings]
      .flatMap((d) => d.journal.lines)
      .filter((l) => l.account === "1145")
      .reduce((s, l) => s + l.debit - l.credit, 0) * 100,
  ) / 100 || 0;

/** ① – ③: the sub-order issued (with the substitute), confirmed and received. */
function runSubOrder() {
  postIssue(world, ctx, { orderId: "po-sub", date: "2026-12-14", lines: suggestIssue(world, ctx, "po-sub").lines }, meta("2026-12-14"));
  confirm(child(), 10, "2026-12-14", { goodQty: 150, employees: hours(["emp-ahmed", "emp-ali"], 1.5), machineH: 1.5, setupH: 0.5, cleanupH: 0.5 });
  postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-sub", "2026-12-14"), isLastReceipt: true }, meta("2026-12-14"));
}

/** ⑤ – ⑬: the main order up to "produced". */
function runMainOrder() {
  const lines = suggestIssue(world, ctx, "po-oj").lines.map((l) => (l.itemId === "itm-sugar" ? { ...l, qty: 21 } : l));
  postIssue(world, ctx, { orderId: "po-oj", date: "2026-12-15", lines }, meta("2026-12-15"));
  confirm(parent(), 10, "2026-12-15", {
    goodQty: 1000,
    employees: hours(["emp-muna"], 5),
    machineH: 5,
    setupH: 0.5,
    cleanupH: 0.5,
    qualityResult: { brix: 11.6, temp: 90, taste: "مطابق", notes: "" },
  });
  ctx.workCenters.find((w) => w.id === "wc-filling")!.laborRatePerHour = 22;
  confirm(parent(), 20, "2026-12-15", { type: "partial", goodQty: 600, employees: hours(["emp-ahmed", "emp-ali", "emp-saad", "emp-huda"], 2), machineH: 2, setupH: 0.5, cleanupH: 0 });
  postReceipt(world, ctx, { ...suggestReceipt(world, ctx, "po-oj", "2026-12-15"), qty: 600, batch: { code: "B-1215", productionDate: "2026-12-15", expiryDate: "2027-06-15" } }, meta("2026-12-15"));
  confirm(parent(), 20, "2026-12-16", {
    type: "final",
    goodQty: 390,
    scrapQty: 10,
    scrapReason: "علب تلفت في الماكينة",
    employees: hours(["emp-ahmed", "emp-ali", "emp-saad"], 2),
    machineH: 1.2,
    setupH: 0,
    cleanupH: 0.5,
  });
  const sugar = parent().components.find((l) => l.itemId === "itm-sugar")!;
  postReturn(world, ctx, { orderId: "po-oj", date: "2026-12-16", lines: [{ componentLineId: sugar.id, qty: 1 }] }, meta("2026-12-16"));
  postReceipt(
    world,
    ctx,
    { ...suggestReceipt(world, ctx, "po-oj", "2026-12-16"), qty: 390, isLastReceipt: true, batch: { code: "B-1216", productionDate: "2026-12-16", expiryDate: "2027-06-16" } },
    meta("2026-12-16"),
  );
}

describe("closing the walkthrough example (CL-12)", () => {
  it("sub-order ④: overhead 50, WIP 6.00 = substitution, FIFO layer → 7.24", () => {
    runSubOrder();
    expect(child().status).toBe("produced");
    const r = closeOrder(world, ctx, "po-sub", meta("2026-12-14"));
    expect(r.doc.actualOverhead).toBe(50);
    expect(r.doc.wipBeforeOverhead).toBe(-44);
    expect(r.doc.wipBeforeClose).toBe(6);
    expect(r.doc.variances.filter((v) => v.amount).map((v) => [v.category, v.amount])).toEqual([["substitution", 6]]);
    expect(r.doc.settlement).toMatchObject({ method: "fifo", inventoryShare: 6, cogsShare: 0, stockQty: 150 });
    const layer = world.layers.find((l) => l.itemId === "itm-oconc" && l.sourceDocId)!;
    expect(layer.unitCost).toBe(7.24);
    expect(r.doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1145", 50, 0],
      ["5930", 0, 40],
      ["5940", 0, 10],
      ["1141", 6, 0],
      ["1145", 0, 6],
    ]);
    expect(orderWip(world, ctx, "po-sub").balance).toBe(0);
    expect(child().status).toBe("closed");
  });

  it("main order: draft → closed, WIP 21.99 in six categories, 33.19 scrap, 7.81 / 3.39, WIP 1145 = 0.00", () => {
    runSubOrder();
    closeOrder(world, ctx, "po-sub", meta("2026-12-14"));
    runMainOrder();
    expect(world.issues.find((g) => g.productionOrderId === "po-oj" && g.source === "manual")!.amount).toBe(1550); // ⑤ with the 7.24 layer
    expect(parent().status).toBe("produced");

    const p = previewClose(world, ctx, "po-oj", "2026-12-17");
    expect(p.errors).toEqual([]);
    expect(p.warnings).toEqual([]);
    const r = closeOrder(world, ctx, "po-oj", meta("2026-12-17"));
    const c = r.doc;
    expect(c.actualOverheadLines.map((l) => [l.code, l.baseAmount, l.amount])).toEqual([
      ["OH-ELEC", 10.2, 163.2],
      ["OH-ADMIN", 516, 51.6],
    ]);
    expect(c.wipBeforeOverhead).toBe(-192.81);
    expect(c.wipBeforeClose).toBe(21.99);
    expect(c.wipMovements.map((m) => m.amount)).toEqual([1550, 360, 420, 272.4, -1991.4, 312, 181.6, -3, -1294.41]);
    expect(c.variances.map((v) => [v.category, v.amount])).toEqual([
      ["materialQty", 0],
      ["materialPrice", -114],
      ["substitution", 0],
      ["resourceUsage", 56],
      ["resourcePrice", 36],
      ["overhead", 10.8],
      ["scrap", 33.19],
      ["outputPrice", 0],
      ["other", 0],
    ]);
    expect(c.variances.find((v) => v.category === "resourceUsage")!.details.map((d) => [d.resource, d.actual, d.target, d.amount, d.costCenterId])).toEqual([
      ["labor", 18, 16, 40, "cc-fill"],
      ["machine", 4.2, 4, 16, "cc-fill"],
    ]);
    expect(c.settlement).toMatchObject({ method: "average", scrap: 33.19, remainder: -11.2, soldQty: 300, stockQty: 690, inventoryShare: -7.81, cogsShare: -3.39 });
    expect(c.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([
      ["1145", 214.8, 0],
      ["5930", 0, 163.2],
      ["5940", 0, 51.6],
      ["5960", 33.19, 0],
      ["1145", 0, 33.19],
      ["1142", 0, 7.81],
      ["5110", 0, 3.39],
      ["1145", 11.2, 0],
    ]);
    expect(journalBalanced(c.journal)).toBe(true);
    expect(c.costRows.find((x) => x.key === "total")).toMatchObject({ planned: 3319, target: 3319 });
    expect(orderWip(world, ctx, "po-oj").balance).toBe(0);
    expect(wip1145()).toBe(0);
    expect(parent().status).toBe("closed");
    // CL-3: nothing moves after closing.
    const sugar = parent().components.find((l) => l.itemId === "itm-sugar")!;
    expect(() => postReturn(world, ctx, { orderId: "po-oj", date: "2026-12-17", lines: [{ componentLineId: sugar.id, qty: 0.5 }] }, meta("2026-12-17"))).toThrow(StockError);
  });

  it("reopen reverses the entry and the cost adjustment; closing again gives the same numbers", () => {
    runSubOrder();
    closeOrder(world, ctx, "po-sub", meta("2026-12-14"));
    runMainOrder();
    const avg = () => world.balances.find((b) => b.itemId === "itm-oj250" && b.warehouseId === "wh-fg")!.avgCost;
    const before = avg();
    const first = closeOrder(world, ctx, "po-oj", meta("2026-12-17"));
    expect(avg()).toBeLessThan(before);
    const re = reopenOrder(world, ctx, first.doc.id, meta("2026-12-17"));
    expect(re.doc.isCorrection).toBe(true);
    expect(re.doc.journal.lines[0]).toMatchObject({ account: "1145", debit: 0, credit: 214.8 });
    expect(avg()).toBeCloseTo(before, 6);
    expect(parent().status).toBe("produced");
    expect(orderWip(world, ctx, "po-oj").balance).toBe(-192.81);
    expect(reopenBlocker(world, ctx, first.doc.id)).toBe(CLOSE_MSG.corrected);
    const again = closeOrder(world, ctx, "po-oj", meta("2026-12-17"));
    expect(amountOf("materialPrice", again.doc)).toBe(-114);
    expect(again.doc.settlement.inventoryShare).toBe(-7.81);
    expect(wip1145()).toBe(0);
  });

  it("conditions: produced only, date after the last movement, open period; no reopen in a closed period", () => {
    runSubOrder();
    expect(previewClose(world, ctx, "po-oj", "2026-12-17").errors).toEqual([CLOSE_MSG.status]);
    expect(previewClose(world, ctx, "po-sub", "2026-12-13").errors).toEqual([CLOSE_MSG.beforeLast("2026-12-14")]);
    const r = closeOrder(world, ctx, "po-sub", meta("2026-12-14"));
    ctx.periods!.find((p) => p.id === "2026-12")!.status = "closed";
    expect(reopenBlocker(world, ctx, r.doc.id)).toBe(CLOSE_MSG.reopenPeriod("كانون الأول 2026"));
    expect(() => reopenOrder(world, ctx, r.doc.id, meta("2026-12-17"))).toThrow(StockError);
  });

  it("warns about excess material not returned and open sub-orders", () => {
    runSubOrder();
    runMainOrder();
    const w = previewClose(world, ctx, "po-oj", "2026-12-17").warnings;
    expect(w).toContain(CLOSE_MSG.subOpen("MO-2026-000002"));
  });

  it("KPIs: awaiting closing, net variance and scrap of the month (corrections negative), open WIP", () => {
    runSubOrder();
    closeOrder(world, ctx, "po-sub", meta("2026-12-14"));
    runMainOrder();
    let k = closingKpis(world, ctx.settings, "2026-12-17");
    expect(k).toMatchObject({ awaiting: 1, netMonth: 6, scrapMonth: 0, openWip: -192.81 });
    expect(k.oldest?.id).toBe("po-oj");
    const first = closeOrder(world, ctx, "po-oj", meta("2026-12-17"));
    reopenOrder(world, ctx, first.doc.id, meta("2026-12-17"));
    closeOrder(world, ctx, "po-oj", meta("2026-12-17"));
    k = closingKpis(world, ctx.settings, "2026-12-17");
    // 6.00 (sub-order) − 11.20 (main, net of scrap): the first closing and its correction cancel out
    expect(k).toMatchObject({ awaiting: 0, oldest: null, netMonth: -5.2, scrapMonth: 33.19, openWip: 0 });
  });
});
