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
import type { Bom, ManufacturingSettings, OverheadRate, ProductionOrder, WorkCenter } from "@/lib/types/manufacturing";
import type { Employee, FiscalPeriod, Item, QualityForm, Uom, Warehouse } from "@/lib/types/reference";
import {
  checkConfirmation,
  completeOrder,
  CONF_MSG,
  confirmationCorrectionBlocker,
  correctConfirmation,
  postConfirmation,
  suggestConfirmation,
  type ConfContext,
  type ConfirmationDraft,
  type ConfWorld,
} from "./confirmation";
import { confirmationKpis } from "./confirmation-kpis";
import { journalBalanced } from "./posting";
import { emptyOrder, releaseOrder, type ReleaseContext, type ReleaseMeta } from "./release";
import { postReceipt, StockError, suggestReceipt, type StockMeta } from "./stock-docs";

const RAW = "wh-raw";
const PACK = "wh-pack";
const items = itemSeed as Item[];
let world: ConfWorld;
let ctx: ConfContext;
let seq = 0;
const counters: Record<string, number> = {};
const meta = (date = "2026-12-15"): StockMeta => ({ date, at: `${date}T10:00:00`, by: "مشرف", newId: (p) => `${p}-${++seq}`, nextNumber: (k) => `${k}-${(counters[k] = (counters[k] ?? 0) + 1)}` });
const rmeta: ReleaseMeta = { date: "2026-12-14", at: "2026-12-14T09:00:00", by: "مصطفى العبيدي", newId: () => "po-sub", nextNumber: () => "MO-2026-000002" };

beforeEach(() => {
  seq = 0;
  for (const k of Object.keys(counters)) delete counters[k];
  const demo: ProductionOrder = { ...emptyOrder("po-oj", "MO-2026-000001", "org-hq", rmeta), productItemId: "itm-oj250", bomId: "bom-oj250-1", qty: 1000, uomId: "uom-can", plannedStart: "2026-12-14", plannedEnd: "2026-12-16", receiptWarehouseId: "wh-fg" };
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
  };
  const workCenters = structuredClone(wcSeed) as WorkCenter[];
  ctx = { items, uoms: uomSeed as Uom[], warehouses: whSeed as Warehouse[], boms: bomSeed as Bom[], settings: settingsSeed as ManufacturingSettings, workCenters, employees: empSeed as Employee[], qualityForms: qfSeed as QualityForm[], periods: periodSeed as FiscalPeriod[] };
  const rctx: ReleaseContext = { boms: ctx.boms, items, uoms: ctx.uoms, workCenters, rates: rateSeed as OverheadRate[], settings: ctx.settings, balances: world.balances, organizationId: "org-hq" };
  releaseOrder(world.orders, "po-oj", rctx, rmeta);
});

const parent = () => world.orders.find((o) => o.id === "po-oj")!;
const child = () => world.orders.find((o) => o.id === "po-sub")!;
const brix = { brix: 11.5, temp: 90, taste: "مطابق", notes: "" };
const hours = (ids: string[], h: number) => ids.map((employeeId) => ({ employeeId, hours: h }));
const draft = (o: ProductionOrder, seqNo: number, patch: Partial<ConfirmationDraft>): ConfirmationDraft => ({ ...suggestConfirmation(world, ctx, o.id, seqNo, "2026-12-15"), ...patch });
const mixing = () => postConfirmation(world, ctx, draft(parent(), 10, { goodQty: 1000, employees: hours(["emp-muna"], 5), machineH: 5, setupH: 0.5, cleanupH: 0.5, qualityResult: brix }), meta());
const fillingPartial = () => {
  ctx.workCenters.find((w) => w.id === "wc-filling")!.laborRatePerHour = 22;
  return postConfirmation(world, ctx, draft(parent(), 20, { type: "partial", goodQty: 600, employees: hours(["emp-ahmed", "emp-ali", "emp-saad", "emp-huda"], 2), machineH: 2, setupH: 0.5, cleanupH: 0 }), meta());
};

describe("confirmation costing (CF-12)", () => {
  it("juicing on the sub-order: 100 + 150 = 250.00", () => {
    const r = postConfirmation(world, ctx, draft(child(), 10, { goodQty: 150, employees: hours(["emp-ahmed", "emp-ali"], 1.5), machineH: 1.5, setupH: 0.5, cleanupH: 0.5 }), meta("2026-12-14"));
    expect([r.doc.laborAmount, r.doc.machineAmount, r.doc.amount]).toEqual([100, 150, 250]);
    expect(r.doc.journal.lines.map((l) => [l.account, l.debit, l.credit, l.costCenterId ?? null])).toEqual([
      ["1145", 250, 0, null],
      ["5910", 0, 100, "cc-juice"],
      ["5920", 0, 150, "cc-juice"],
    ]);
    expect(child().workOrders[0].status).toBe("done");
    expect(child().status).toBe("in_progress");
  });

  it("mixing final: 120 + 240 = 360, filling becomes ready", () => {
    const r = mixing();
    expect([r.doc.laborAmount, r.doc.machineAmount]).toEqual([120, 240]);
    expect(parent().workOrders.map((w) => w.status)).toEqual(["done", "ready"]);
  });

  it("filling partial at the new rate 22: 420 and backflush 272.40", () => {
    mixing();
    const r = fillingPartial();
    expect([r.doc.laborAmount, r.doc.machineAmount, r.doc.laborRate]).toEqual([220, 200, 22]);
    const bf = world.issues.find((g) => g.id === r.doc.backflushIssueId)!;
    expect(bf.lines.map((l) => [l.itemId, l.qty])).toEqual([["itm-can", 606], ["itm-straw", 600]]);
    expect(bf.amount).toBe(272.4);
    expect(bf.triggeredBy).toBe(r.doc.number);
    expect(parent().workOrders[1].status).toBe("in_progress");
  });

  it("filling final with 10 scrap: 312 and backflush 181.60", () => {
    mixing();
    fillingPartial();
    const r = postConfirmation(world, ctx, draft(parent(), 20, { type: "final", goodQty: 390, scrapQty: 10, scrapReason: "علب تلفت في الماكينة", employees: hours(["emp-ahmed", "emp-ali", "emp-saad"], 2), machineH: 1.2, setupH: 0, cleanupH: 0.5 }), meta("2026-12-16"));
    expect([r.doc.laborAmount, r.doc.machineAmount]).toEqual([176, 136]);
    expect(world.issues.find((g) => g.id === r.doc.backflushIssueId)!.amount).toBe(181.6);
    expect(parent().workOrders[1].actual).toMatchObject({ good: 990, scrap: 10, runH: 14 });
    expect(parent().scrapQty).toBe(10);
    expect(world.confirmations.every((c) => journalBalanced(c.journal))).toBe(true);
  });
});

describe("confirmation rules", () => {
  it("suggests setup only on the first confirmation on the center", () => {
    mixing();
    expect(suggestConfirmation(world, ctx, "po-oj", 20, "2026-12-15").setupH).toBe(0.5);
    fillingPartial();
    expect(suggestConfirmation(world, ctx, "po-oj", 20, "2026-12-15").setupH).toBe(0);
  });

  it("refuses a waiting work order, over-confirmation, a missing Brix and foreign employees", () => {
    const errs = (d: ConfirmationDraft) => checkConfirmation(world, ctx, d).errors;
    expect(errs(draft(parent(), 20, { goodQty: 10, employees: hours(["emp-ahmed"], 1) }))).toEqual([CONF_MSG.waiting]);
    expect(errs(draft(parent(), 10, { goodQty: 1000, employees: hours(["emp-muna"], 5), qualityResult: { ...brix, brix: null } }))).toContain(CONF_MSG.quality("قراءة Brix"));
    expect(errs(draft(parent(), 10, { goodQty: 1021, employees: hours(["emp-muna"], 5), qualityResult: brix }))).toContain(CONF_MSG.overOrder(1020));
    mixing();
    expect(errs(draft(parent(), 20, { goodQty: 10, employees: hours(["emp-muna"], 1) }))).toContain(CONF_MSG.employeeNotAllowed("منى فاضل التميمي", "خط التعبئة"));
    expect(errs(draft(parent(), 20, { goodQty: 10, employees: [] }))).toContain(CONF_MSG.employeesRequired);
    expect(() => postConfirmation(world, ctx, draft(parent(), 20, { goodQty: 1001, employees: hours(["emp-ahmed"], 1) }), meta())).toThrow(StockError);
  });

  it("receipts are limited by the good quantity of the last operation (GR-2)", () => {
    mixing();
    fillingPartial();
    const d = { ...suggestReceipt(world, ctx, "po-oj", "2026-12-15"), batch: { code: "B-1215", productionDate: "2026-12-15", expiryDate: "2027-06-15" } };
    expect(d.qty).toBe(600);
    expect(() => postReceipt(world, ctx, { ...d, qty: 601 }, meta())).toThrow(StockError);
    expect(postReceipt(world, ctx, d, meta()).doc.amount).toBe(1991.4);
  });

  it("corrections reverse everything and respect the next operation and receipts", () => {
    const m = mixing();
    const p = fillingPartial();
    expect(confirmationCorrectionBlocker(world, m.doc.id)).toBe(CONF_MSG.nextConfirmed);
    const cans = () => world.balances.find((b) => b.itemId === "itm-can")!.onHand;
    const before = cans();
    const c = correctConfirmation(world, ctx, p.doc.id, meta());
    expect(cans()).toBe(before + 606);
    expect(world.issues.find((g) => g.id === p.doc.backflushIssueId)!.correctedById).toBeTruthy();
    expect(parent().workOrders[1]).toMatchObject({ status: "ready", actual: { good: 0, runH: 0 } });
    expect(c.doc.journal.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([["1145", 0, 420], ["5910", 220, 0], ["5920", 200, 0]]);
    correctConfirmation(world, ctx, m.doc.id, meta());
    expect(parent().workOrders.map((w) => w.status)).toEqual(["ready", "waiting"]);
    expect(parent().status).toBe("released");
  });
});

describe("complete the order in one step (FC-1) and KPIs", () => {
  it("issues, confirms and receives the sub-order as separate documents", () => {
    const r = completeOrder(world, ctx, "po-sub", { date: "2026-12-14", quality: {}, batch: null }, meta("2026-12-14"));
    expect(r.docs.map((d) => d.kind)).toEqual(["goodsIssue", "confirmation", "goodsReceipt"]);
    expect(child().status).toBe("produced");
    expect(child().workOrders[0]).toMatchObject({ status: "done", actual: { good: 150 } });
    expect(world.receipts[0].amount).toBe(1200);
  });

  it("refuses when a quality form is missing and changes nothing", () => {
    const before = JSON.stringify(world);
    const copy = structuredClone(world);
    expect(() => completeOrder(copy, ctx, "po-oj", { date: "2026-12-15", quality: {}, batch: null }, meta())).toThrow(StockError);
    expect(JSON.stringify(world)).toBe(before);
  });

  it("KPIs: hours, scrap %, absorption with corrections negative", () => {
    mixing();
    const p = fillingPartial();
    correctConfirmation(world, ctx, p.doc.id, meta());
    const k = confirmationKpis(world.confirmations, world.orders, "2026-12-15");
    expect(k.hoursToday).toBe(5);
    expect(k.absorptionMonth).toBe(360);
    expect(k.scrapPct).toBe(0);
    expect(k.efficiencyByCenter.map((e) => e.workCenterId)).toEqual(["wc-mixing"]);
  });
});
