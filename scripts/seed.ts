/**
 * Generates the production-order seed by running the engine on a scenario, so every
 * released/in-progress/produced/closed order is consistent with its BOM, rates and reservations.
 *
 *   npm run seed
 *
 * Execution goes through the stock and confirmation engines too (lib/engine/stock-docs.ts, confirmation.ts):
 * issues, operation confirmations (with their backflush), receipts, returns, a purchase receipt and a
 * correction, with their batches, FIFO layers and journal entries.
 *
 * Writes:
 *   mock-data/manufacturing/{production-orders,confirmations,closings}.json
 *   mock-data/reference/sales.json (sales placeholder: quantities sold per product batch)
 *   mock-data/inventory/{balances,batches,cost-layers,goods-issues,goods-receipts}.json
 *   mock-data/audit.json (replaces its productionOrder / goodsIssue / goodsReceipt entries)
 *
 * The walkthrough demo (1000 cans of orange juice) stays a draft, and the stock left unreserved for it
 * matches the walkthrough: concentrate 50 L, orange 250 kg, orange grade B 400 kg in م-خام.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Bom, ManufacturingSettings, OperationConfirmation, ProductionOrderClosing, OverheadRate, ProductionOrder, QualityValues, WorkCenter, WorkOrder } from "@/lib/types/manufacturing";
import type { Batch, CostLayer, GoodsIssue, GoodsReceipt, InventoryBalance } from "@/lib/types/inventory";
import type { AuditEntry } from "@/lib/types/common";
import type { Employee, Item, Organization, QualityForm, SaleRecord, Uom, Warehouse } from "@/lib/types/reference";
import { closeOrder, type ClosingContext, type ClosingWorld } from "@/lib/engine/closing";
import { postConfirmation, type ConfContext } from "@/lib/engine/confirmation";
import { emptyOrder, receiptWarehouseFor, releaseOrder, type ReleaseContext, type ReleaseMeta } from "@/lib/engine/release";
import { committed, releaseReservations, unreserveOrder } from "@/lib/engine/reservation";
import { round6 } from "@/lib/engine/explode";
import {
  correctIssue,
  postIssue,
  postOtherReceipt,
  postReceipt,
  postReturn,
  suggestIssue,
  suggestReceipt,
  type StockMeta,
} from "@/lib/engine/stock-docs";

const ROOT = join(__dirname, "..");
const read = <T>(p: string): T => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const write = (p: string, data: unknown) => {
  mkdirSync(join(ROOT, p, ".."), { recursive: true });
  writeFileSync(join(ROOT, p), JSON.stringify(data, null, 2) + "\n");
};

const boms = read<Bom[]>("mock-data/manufacturing/boms.json");
const items = read<Item[]>("mock-data/reference/items.json");
const settings = read<ManufacturingSettings>("mock-data/manufacturing/settings.json");

// Stock at the start of the scenario (base units, cost per base unit).
const RAW = "wh-raw", PACK = "wh-pack", COLD = "wh-cold", FG = "wh-fg";
const opening: [string, string, number][] = [
  // Concentrate: the opening stock and the November order are used up by the November juice order; later juice
  // orders wait on their own sub-orders, so only the walkthrough's 50 L at 8.00 remain (FIFO).
  ["itm-oconc", RAW, 100],
  ["itm-orange", RAW, 4000],
  ["itm-orange-b", RAW, 400],
  ["itm-sugar", RAW, 900],
  ["itm-citric", RAW, 120],
  ["itm-water", RAW, 50000],
  ["itm-mango-pulp", COLD, 2200],
  ["itm-apple", COLD, 5200],
  ["itm-can", PACK, 26000],
  ["itm-straw", PACK, 26000],
  ["itm-batchlabel", PACK, 400],
  ["itm-pet1l", PACK, 5200],
  ["itm-cap", PACK, 5200],
  ["itm-carton24", PACK, 600],
  ["itm-oj250", FG, 3200],
  ["itm-mj250", FG, 2100],
  ["itm-aj1l", FG, 900],
];
// Opening cost of finished goods without a current cost (no cost history in the item master).
const OPENING_COST: Record<string, number> = { "itm-oj250": 3.25 };
const costOf = (id: string) => OPENING_COST[id] ?? items.find((i) => i.id === id)?.currentCost ?? items.find((i) => i.id === id)?.standardCost ?? 0;
const balances: InventoryBalance[] = opening.map(([itemId, warehouseId, onHand]) => ({ itemId, warehouseId, onHand, avgCost: costOf(itemId) }));
const OPENING_DATE = "2026-10-31";

// FIFO items open with one layer at the current cost.
const layers: CostLayer[] = balances
  .filter((b) => items.find((i) => i.id === b.itemId)!.costMethod === "fifo")
  .map((b) => ({ id: `lay-open-${b.itemId.slice(4)}`, itemId: b.itemId, warehouseId: b.warehouseId, date: OPENING_DATE, qty: b.onHand, originalQty: b.onHand, unitCost: b.avgCost, sourceDocId: null }));

// Batch-tracked items open with a few lots; apple and mango pulp also get an expired and a locked lot (GI-5).
const LOTS: Record<string, { code: string; share: number; prod: string; exp: string | null; status?: Batch["status"] }[]> = {
  "itm-apple": [
    { code: "AP-2610-07", share: 0.35, prod: "2026-10-07", exp: "2027-01-05" },
    { code: "AP-2611-02", share: 0.4, prod: "2026-11-02", exp: "2027-01-30" },
    { code: "AP-2611-20", share: 0.25, prod: "2026-11-20", exp: "2027-02-18" },
  ],
  "itm-mango-pulp": [
    { code: "MP-IN-4471", share: 0.55, prod: "2026-09-15", exp: "2027-03-15" },
    { code: "MP-IN-4502", share: 0.45, prod: "2026-10-01", exp: "2027-04-01" },
  ],
  "itm-oj250": [
    { code: "MO-2026-OPEN-1", share: 0.6, prod: "2026-10-20", exp: "2027-04-20" },
    { code: "MO-2026-OPEN-2", share: 0.4, prod: "2026-10-28", exp: "2027-04-28" },
  ],
  "itm-mj250": [{ code: "MJ-2610-25", share: 1, prod: "2026-10-25", exp: "2027-04-25" }],
  "itm-aj1l": [{ code: "AJ-2610-18", share: 1, prod: "2026-10-18", exp: "2027-04-18" }],
};
const batches: Batch[] = [];
for (const b of balances) {
  for (const [i, lot] of (LOTS[b.itemId] ?? []).entries())
    batches.push({ id: `bt-open-${b.itemId.slice(4)}-${i + 1}`, code: lot.code, itemId: b.itemId, warehouseId: b.warehouseId, qty: round6(b.onHand * lot.share), productionDate: lot.prod, expiryDate: lot.exp, receivedAt: `${lot.prod}T12:00:00`, status: lot.status ?? "available", sourceDocId: null });
}
// Not issuable: counted on hand, skipped by FEFO.
const extraLots: [string, string, string, number, string, string | null, Batch["status"]][] = [
  ["itm-apple", COLD, "AP-2608-21", 40, "2026-08-21", "2026-11-12", "available"],
  ["itm-apple", COLD, "AP-2610-15", 25, "2026-10-15", "2027-01-15", "locked"],
];
for (const [itemId, wh, code, qty, prod, exp, status] of extraLots) {
  batches.push({ id: `bt-open-${code.toLowerCase()}`, code, itemId, warehouseId: wh, qty, productionDate: prod, expiryDate: exp, receivedAt: `${prod}T12:00:00`, status, sourceDocId: null });
  const bal = balances.find((b) => b.itemId === itemId && b.warehouseId === wh)!;
  bal.onHand += qty;
}

const ctx: ReleaseContext = {
  boms,
  items,
  uoms: read<Uom[]>("mock-data/reference/uoms.json"),
  workCenters: read<WorkCenter[]>("mock-data/manufacturing/work-centers.json"),
  rates: read<OverheadRate[]>("mock-data/manufacturing/overhead-rates.json"),
  settings,
  balances,
  organizationId: "org-hq",
};

const world: ClosingWorld = {
  orders: [],
  balances,
  batches,
  layers,
  issues: [] as GoodsIssue[],
  receipts: [] as GoodsReceipt[],
  confirmations: [] as OperationConfirmation[],
  closings: [] as ProductionOrderClosing[],
};
// No periods: the history was posted while its months were open.
const sctx: ConfContext = {
  items,
  uoms: ctx.uoms,
  warehouses: read<Warehouse[]>("mock-data/reference/warehouses.json"),
  boms,
  settings,
  workCenters: ctx.workCenters,
  employees: read<Employee[]>("mock-data/reference/employees.json"),
  qualityForms: read<QualityForm[]>("mock-data/reference/quality-forms.json"),
};
// Sales placeholder: part of every product batch is sold the day after it is received.
const sales: SaleRecord[] = [];
const cctx: ClosingContext = {
  ...sctx,
  rates: ctx.rates,
  sales,
  organizationId: "org-hq",
  defaultCostCenterId: read<Organization>("mock-data/reference/organization.json").defaultCostCenterId,
};
const docCounters: Record<string, number> = {};
const DOC_PREFIX = { goodsIssue: "GI", goodsReceipt: "GR", journal: "JE", confirmation: "CNF", closing: "CLS" } as const;
let idSeq = 0;
const smeta = (date: string, time: string, by: string): StockMeta => ({
  date,
  at: at(date, time),
  by,
  newId: (p) => `${p}-s${String(++idSeq).padStart(4, "0")}`,
  nextNumber: (k) => `${DOC_PREFIX[k]}-2026-${String((docCounters[k] = (docCounters[k] ?? 0) + 1)).padStart(6, "0")}`,
});

const USERS = {
  plan: { userId: "u-plan", userName: "مصطفى العبيدي", role: "production_planner" },
  acc: { userId: "u-acc", userName: "زينب الربيعي", role: "accountant" },
  pstore: { userId: "u-pstore", userName: "رسل الخفاجي", role: "production_storekeeper" },
  mstore: { userId: "u-mstore", userName: "عمار الدليمي", role: "materials_storekeeper" },
  sup: { userId: "u-sup", userName: "حيدر الساعدي", role: "work_center_supervisor" },
};
const LABEL = {
  create: "إنشاء أمر الإنتاج",
  release: "إطلاق أمر الإنتاج",
  start: "بدء التنفيذ (أول صرف)",
  produce: "اكتمال الإنتاج (آخر استلام)",
  close: "إغلاق أمر الإنتاج",
  cancel: "إلغاء أمر الإنتاج",
  unreserve: "إلغاء حجز الأمر",
};

const orders: ProductionOrder[] = world.orders;
const audit: AuditEntry[] = [];
let seq = 0;
let auditSeq = 0;
const number = () => `MO-2026-${String(++seq).padStart(6, "0")}`;
const log = (orderId: string, action: keyof typeof LABEL, at: string, who: keyof typeof USERS, details?: string) =>
  audit.push({ id: `aud-po-${String(++auditSeq).padStart(3, "0")}`, entity: "productionOrder", entityId: orderId, action, label: LABEL[action], at, ...USERS[who], ...(details ? { details } : {}) } as AuditEntry);
const DOC_LABEL = { goodsIssue: "ترحيل إخراج مخزني", goodsReceipt: "ترحيل إدخال مخزني", confirmation: "ترحيل تأكيد عملية", closing: "ترحيل مستند إغلاق", correction: "تصحيح مستند" };
let docAuditSeq = 0;
const logDoc = (entity: "goodsIssue" | "goodsReceipt" | "confirmation" | "closing", doc: GoodsIssue | GoodsReceipt | OperationConfirmation | ProductionOrderClosing, who: keyof typeof USERS) =>
  audit.push({
    id: `aud-doc-${String(++docAuditSeq).padStart(3, "0")}`,
    entity,
    entityId: doc.id,
    action: doc.isCorrection ? "correct" : "post",
    label: doc.isCorrection ? DOC_LABEL.correction : DOC_LABEL[entity],
    at: doc.postedAt,
    ...USERS[who],
    details: doc.number,
  } as AuditEntry);

interface Step {
  key: string;
  bom: string;
  qty: number;
  date: string;
  start: string;
  end: string;
  priority?: "urgent";
  salesOrderRef?: string;
  notes?: string;
  /** Final state */
  to: "draft" | "released" | "in_progress" | "produced" | "closed" | "cancelled";
  /** Sub-order quantities by component item (default: the suggestion) */
  sub?: Record<string, number>;
  /** in_progress: share received so far (0…1) */
  received?: number;
  /** scrap reported on the last work order */
  scrap?: number;
  unreserve?: string;
  cancelReleased?: boolean;
  /** Order-level receipt warehouse (used when the BOM has none) */
  receipt?: string;
}

const at = (d: string, h = "09:00") => `${d}T${h}:00`;

function make(s: Step): ProductionOrder {
  const bom = boms.find((b) => b.id === s.bom)!;
  const id = `po-${s.key}`;
  const meta = { date: s.date, at: at(s.date, "08:30"), by: USERS.plan.userName };
  const o: ProductionOrder = {
    ...emptyOrder(id, number(), "org-hq", meta),
    productItemId: bom.productItemId,
    bomId: bom.id,
    qty: s.qty,
    uomId: bom.uomId,
    plannedStart: s.start,
    plannedEnd: s.end,
    priority: s.priority ?? "normal",
    receiptWarehouseId: bom.receiptWarehouseId ?? s.receipt ?? receiptWarehouseFor(bom, settings),
    source: s.salesOrderRef ? "sales_order" : "manual",
    salesOrderRef: s.salesOrderRef ?? null,
    notes: s.notes ?? "",
  };
  orders.push(o);
  log(id, "create", meta.at, "plan");
  return o;
}

// Crew per work center when the center has no allowed list.
const CREW: Record<string, string[]> = {
  "wc-mixing": ["emp-muna"],
  "wc-washing": ["emp-yasir", "emp-zahraa", "emp-huda"],
  "wc-packing": ["emp-zahraa", "emp-yasir"],
};
// Actual time against the plan, varied per work order so efficiency is not a flat 100%.
const PACE = [1, 1.08, 0.96, 1.12, 1.04];
const paceOf = (o: ProductionOrder, w: WorkOrder) => PACE[(Number(o.number.slice(-3)) + w.seq / 10) % PACE.length];
const usedCenters = new Map<string, Set<string>>();

/** A plausible quality record inside the form's range. */
function qualityValues(formId: string | null): QualityValues | null {
  const form = sctx.qualityForms.find((f) => f.id === formId);
  if (!form) return null;
  return Object.fromEntries(form.fields.map((f) => [f.key, f.type === "number" ? round6(((f.min ?? 0) + (f.max ?? f.min ?? 0)) / 2) : f.type === "select" ? f.options?.[0] ?? null : ""]));
}

/** Posts a confirmation for `qty` units on a work order: crew run hours, machine time, setup once, cleanup on final. */
function confirm(o: ProductionOrder, w: WorkOrder, qty: number, when: string, time: string, final: boolean, scrap = 0) {
  const wc = ctx.workCenters.find((c) => c.id === w.workCenterId)!;
  const share = qty / o.qty;
  const crew = wc.allowedEmployees.length ? wc.allowedEmployees.map((e) => e.employeeId) : CREW[wc.id] ?? ["emp-muna"];
  const n = Math.min(crew.length, Math.max(w.workers, wc.defaultWorkers > 0 ? 1 : 0));
  const runH = Math.round(w.plannedRunH * share * paceOf(o, w) * 100) / 100;
  const seen = usedCenters.get(o.id) ?? new Set<string>();
  const r = postConfirmation(
    world,
    sctx,
    {
      orderId: o.id,
      workOrderSeq: w.seq,
      date: when,
      type: final ? "final" : "partial",
      goodQty: round6(qty - scrap),
      scrapQty: scrap,
      scrapReason: scrap ? "تلف أثناء التشغيل" : "",
      setupH: seen.has(wc.id) ? 0 : Math.round((wc.setupMinutes / 60) * 100) / 100,
      machineH: Math.round(w.plannedMachineH * share * paceOf(o, w) * 100) / 100,
      cleanupH: final ? Math.round((wc.cleanupMinutes / 60) * 100) / 100 : 0,
      employees: crew.slice(0, n).map((employeeId) => ({ employeeId, hours: runH || 0.25 })),
      qualityResult: qualityValues(w.qualityFormId),
      notes: "",
    },
    smeta(when, time, USERS.sup.userName),
  );
  seen.add(wc.id);
  usedCenters.set(o.id, seen);
  logDoc("confirmation", r.doc, "sup");
  if (r.doc.backflushIssueId) logDoc("goodsIssue", world.issues.find((g) => g.id === r.doc.backflushIssueId)!, "sup");
}

/** Issue the manual lines and confirm the work orders: all of them (finish), or the first one. */
function execute(o: ProductionOrder, when: string, doneAll: boolean, scrap = 0) {
  const issue = postIssue(world, sctx, { orderId: o.id, date: when, lines: suggestIssue(world, sctx, o.id).lines }, smeta(when, "08:00", USERS.mstore.userName));
  logDoc("goodsIssue", issue.doc, "mstore");
  o.workOrders.forEach((w, i) => {
    if (!doneAll && i > 0) return;
    const last = i === o.workOrders.length - 1;
    confirm(o, w, o.qty, when, `${String(10 + i * 2).padStart(2, "0")}:00`, true, last ? scrap : 0);
  });
  log(o.id, "start", at(when, "08:00"), "mstore");
}

const addMonths = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCMonth(t.getUTCMonth() + n);
  return t.toISOString().slice(0, 10);
};

function receive(o: ProductionOrder, qty: number, when: string, last: boolean) {
  const d = suggestReceipt(world, sctx, o.id, when);
  const shelf = (b: typeof d.batch) => (b ? { ...b, expiryDate: items.find((i) => i.id === o.productItemId)?.hasExpiry ? addMonths(when, 6) : null } : null);
  const r = postReceipt(
    world,
    sctx,
    { ...d, qty, batch: shelf(d.batch), byProducts: d.byProducts.map((bp) => ({ ...bp, qty: round6((bp.qty * qty) / (d.qty || 1)) })), isLastReceipt: last },
    smeta(when, "16:00", USERS.pstore.userName),
  );
  logDoc("goodsReceipt", r.doc, "pstore");
  sell(o, r.doc, when);
}

const CUSTOMERS = ["أسواق المنصور", "هايبر ماركت الكرادة", "شركة الوفاء للتوزيع", "مطاعم بيت بغداد", "فندق بابل", "أسواق الحمراء — الحارثية"];
const SOLD = [0.6, 0.45, 0.7, 0.55, 0.8];
function sell(o: ProductionOrder, r: GoodsReceipt, when: string) {
  const item = items.find((i) => i.id === o.productItemId)!;
  if (item.tracking !== "batch") return;
  for (const l of r.lines.filter((x) => x.role === "product" && x.qty > 0)) {
    const code = batches.find((b) => b.id === l.batches[0]?.batchId)?.code;
    if (!code) continue;
    const n = sales.length;
    const qty = Math.round(l.qty * SOLD[n % SOLD.length]);
    const unit = round6(l.amount / l.qty);
    const date = addDays(when, 1) > TODAY ? TODAY : addDays(when, 1);
    sales.push({ id: `sale-${n + 1}`, number: `SI-2026-${String(380 + n).padStart(6, "0")}`, date, customer: CUSTOMERS[n % CUSTOMERS.length], itemId: item.id, batchCode: code, qty, unitCost: unit, amount: Math.round(qty * unit * 100) / 100 });
  }
}

function run(s: Step) {
  const o = make(s);
  if (s.to === "draft") return o;
  if (s.to === "cancelled" && !s.cancelReleased) {
    o.status = "cancelled";
    o.cancelledAt = at(s.date, "15:00");
    log(o.id, "cancel", o.cancelledAt, "plan", "أُلغي قبل الإطلاق");
    return o;
  }
  const subQtys = Object.fromEntries(Object.entries(s.sub ?? {}).map(([itemId, q]) => [o.id + "-c" + (subLineIndex(o, itemId) + 1), q]));
  const meta: ReleaseMeta = { date: s.date, at: at(s.date, "09:00"), by: USERS.plan.userName, newId: () => `po-${s.key}-sub${orders.length}`, nextNumber: number };
  const created = releaseOrder(orders, o.id, ctx, meta, subQtys);
  log(o.id, "release", meta.at, "plan", created.length ? `أوامر فرعية: ${created.map((id) => orders.find((x) => x.id === id)!.number).join("، ")}` : undefined);
  for (const id of created) {
    log(id, "create", meta.at, "plan", `أمر فرعي من ${o.number}`);
    log(id, "release", meta.at, "plan");
  }
  // Sub-orders of finished parents are finished first (their output was consumed by the parent).
  const children = created.map((id) => orders.find((x) => x.id === id)!);
  if (s.to === "in_progress" || s.to === "produced" || s.to === "closed") for (const c of children) finish(c, s.date, s.to === "closed" ? "closed" : "produced");

  if (s.unreserve) {
    unreserveOrder(orders, balances, o.id, { user: USERS.plan.userName, at: at(s.unreserve, "11:00") });
    log(o.id, "unreserve", at(s.unreserve, "11:00"), "plan", "حُرِّر المحجوز للأوامر العاجلة");
  }
  if (s.to === "cancelled") {
    releaseReservations(orders, balances, o.id);
    o.status = "cancelled";
    o.cancelledAt = at(s.end, "14:00");
    log(o.id, "cancel", o.cancelledAt, "plan", "أُلغي بلا حركات: تغيّرت خطة المبيعات");
    for (const c of children) if (c.status === "released") {
      releaseReservations(orders, balances, c.id);
      c.status = "cancelled";
      c.cancelledAt = o.cancelledAt;
      log(c.id, "cancel", o.cancelledAt, "plan", `أُلغي مع الأمر الأب ${o.number}`);
    }
    return o;
  }
  if (s.to === "released") return o;
  if (s.to === "in_progress") {
    execute(o, s.start, false);
    if (s.received) {
      const qty = Math.round(o.qty * s.received);
      const day = s.end < TODAY ? s.end : TODAY;
      // Middle operations finish, the last one is partly confirmed for what is received.
      o.workOrders.slice(1).forEach((w, i, rest) => (i < rest.length - 1 ? confirm(o, w, o.qty, day, `${11 + i}:00`, true) : confirm(o, w, qty, day, `${11 + i}:00`, false)));
      receive(o, qty, day, false);
    }
    return o;
  }
  finish(o, s.date, s.to, s.scrap);
  return o;
}

function subLineIndex(o: ProductionOrder, itemId: string): number {
  // Lines are numbered in explosion order; the semi-finished line is a direct BOM component.
  const bom = boms.find((b) => b.id === o.bomId)!;
  return [...bom.components].sort((a, b) => a.seq - b.seq).findIndex((c) => c.itemId === itemId);
}

function finish(o: ProductionOrder, from: string, to: "produced" | "closed", scrap = 0) {
  if (o.status === "released") execute(o, o.plannedStart < from ? from : o.plannedStart, true, scrap);
  receive(o, o.qty - scrap - o.receivedQty, o.plannedEnd, true);
  o.producedAt = at(o.plannedEnd, "16:00");
  log(o.id, "produce", o.producedAt, "pstore");
  if (to === "closed") {
    const r = closeOrder(world, cctx, o.id, smeta(addDays(o.plannedEnd, 3), "12:00", USERS.acc.userName));
    logDoc("closing", r.doc, "acc");
    log(o.id, "close", r.doc.postedAt, "acc", r.doc.number);
  }
}

function addDays(d: string, n: number): string {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

// ---- Scenario (chronological; "today" is 2026-12-15) --------------------
const OJ = "bom-oj250-1", OJ2 = "bom-oj250-2", MJ = "bom-mj250-2", AJ = "bom-aj1l-1", OC = "bom-oconc-1";
const TODAY = "2026-12-15";
const steps: Step[] = [
  { key: "n01", bom: OC, receipt: RAW, qty: 300, date: "2026-11-02", start: "2026-11-02", end: "2026-11-02", to: "closed" },
  { key: "n02", bom: OJ, qty: 2000, date: "2026-11-03", start: "2026-11-04", end: "2026-11-05", sub: { "itm-oconc": 0 }, to: "closed", salesOrderRef: "SO-2026-000271" },
  { key: "n03", bom: MJ, qty: 1500, date: "2026-11-09", start: "2026-11-10", end: "2026-11-11", to: "closed", scrap: 12 },
  { key: "n04", bom: AJ, qty: 800, date: "2026-11-16", start: "2026-11-17", end: "2026-11-18", to: "closed" },
  { key: "n05", bom: OJ, qty: 600, date: "2026-11-20", start: "2026-11-23", end: "2026-11-24", to: "cancelled", notes: "طلبية فندق الرشيد أُجّلت إلى كانون الثاني" },
  { key: "n06", bom: OJ, qty: 1500, date: "2026-12-01", start: "2026-12-02", end: "2026-12-03", to: "produced", scrap: 8 },
  { key: "n07", bom: MJ, qty: 1000, date: "2026-12-03", start: "2026-12-04", end: "2026-12-05", to: "produced" },
  { key: "n08", bom: MJ, qty: 800, date: "2026-12-05", start: "2026-12-08", end: "2026-12-09", to: "cancelled", cancelReleased: true },
  { key: "n09", bom: AJ, qty: 400, date: "2026-12-07", start: "2026-12-10", end: "2026-12-11", to: "released", notes: "متأخر: عطل في ماكنة نفخ القناني" },
  { key: "n10", bom: AJ, qty: 1200, date: "2026-12-09", start: "2026-12-10", end: "2026-12-17", to: "in_progress", received: 0.4 },
  { key: "n11", bom: OJ2, qty: 1200, date: "2026-12-11", start: "2026-12-12", end: "2026-12-15", to: "in_progress", notes: "قائمة بديلة بلا سكر لطلبية المستشفى" },
  { key: "n12", bom: MJ, qty: 2000, date: "2026-12-12", start: "2026-12-13", end: "2026-12-16", priority: "urgent", salesOrderRef: "SO-2026-000318", to: "in_progress" },
  { key: "n13", bom: AJ, qty: 600, date: "2026-12-12", start: "2026-12-20", end: "2026-12-21", to: "released", unreserve: "2026-12-13" },
  { key: "n13b", bom: MJ, qty: 600, date: "2026-12-12", start: "2026-12-22", end: "2026-12-23", to: "released", notes: "مخزون أمان لموسم الأعياد" },
  { key: "n14", bom: OJ, qty: 3000, date: "2026-12-13", start: "2026-12-18", end: "2026-12-20", to: "released", salesOrderRef: "SO-2026-000322" },
  { key: "n15", bom: MJ, qty: 1500, date: "2026-12-14", start: "2026-12-15", end: "2026-12-16", priority: "urgent", to: "released", notes: "بانتظار وصول لب المانجو من المورد" },
  { key: "n16", bom: OC, receipt: RAW, qty: 400, date: "2026-12-14", start: "2026-12-22", end: "2026-12-22", to: "released" },
  { key: "demo", bom: OJ, qty: 1000, date: "2026-12-14", start: "2026-12-14", end: "2026-12-16", to: "draft", notes: "أمر مثال العصير — يُطلق مباشرة للعرض" },
  { key: "n18", bom: OJ, qty: 800, date: "2026-12-15", start: "2026-12-16", end: "2026-12-17", to: "released" },
  { key: "n19", bom: MJ, qty: 1200, date: "2026-12-15", start: "2026-12-21", end: "2026-12-22", to: "draft" },
  { key: "n20", bom: AJ, qty: 900, date: "2026-12-15", start: "2026-12-23", end: "2026-12-24", to: "draft" },
  { key: "n21", bom: OJ, qty: 500, date: "2026-12-15", start: "2026-12-28", end: "2026-12-29", to: "draft", salesOrderRef: "SO-2026-000330" },
];

// Movements outside the order steps, on their dates.
const extras: Record<string, () => void> = {
  // n06: 2 kg of sugar left on the line — returned at the original issue cost.
  n06: () => {
    const o = orders.find((x) => x.id === "po-n06")!;
    const sugar = o.components.find((l) => l.itemId === "itm-sugar")!;
    const r = postReturn(world, sctx, { orderId: o.id, date: "2026-12-03", lines: [{ componentLineId: sugar.id, qty: 2 }], notes: "متبقٍ على خط الخلط بعد التشغيلة" }, smeta("2026-12-03", "17:00", USERS.mstore.userName));
    logDoc("goodsReceipt", r.doc, "mstore");
  },
  // A purchase of citric acid arrives (simplified other receipt).
  n09: () => {
    const r = postOtherReceipt(
      world,
      sctx,
      { date: "2026-12-08", sourceRef: "PO-2026-000148 — شركة الرافدين للمواد الغذائية", lines: [{ itemId: "itm-citric", qty: 50, warehouseId: RAW, unitCost: 4.6, batch: null }], notes: "" },
      smeta("2026-12-08", "11:30", USERS.mstore.userName),
    );
    logDoc("goodsReceipt", r.doc, "mstore");
  },
  // n10: 20 kg of apple issued twice by mistake, corrected the next morning.
  n10: () => {
    const o = orders.find((x) => x.id === "po-n10")!;
    const apple = o.components.find((l) => l.itemId === "itm-apple")!;
    const wrong = postIssue(world, sctx, { orderId: o.id, date: "2026-12-10", lines: [{ componentLineId: apple.id, itemId: "itm-apple", qty: 20, uomId: apple.uomId, warehouseId: apple.issueWarehouseId }], notes: "صرف إضافي" }, smeta("2026-12-10", "13:00", USERS.mstore.userName));
    logDoc("goodsIssue", wrong.doc, "mstore");
    const c = correctIssue(world, sctx, wrong.doc.id, smeta("2026-12-11", "08:15", USERS.mstore.userName));
    c.doc.notes = "صُرف بالخطأ: الكمية مصروفة في المستند السابق";
    logDoc("goodsIssue", c.doc, "mstore");
  },
};
for (const s of steps) {
  run(s);
  extras[s.key]?.();
}

// ---- Final balances --------------------------------------------------------
// Stock not moved by these orders (sales, counts) is settled on the opening stock: its FIFO layer and lots.
function adjustOpening(b: InventoryBalance, target: number) {
  const delta = round6(target - b.onHand);
  if (Math.abs(delta) < 1e-9) return;
  const item = items.find((i) => i.id === b.itemId)!;
  if (item.costMethod === "fifo") {
    const l = layers.find((x) => x.itemId === b.itemId && x.warehouseId === b.warehouseId && !x.sourceDocId);
    if (!l || l.qty + delta < -1e-9) throw new Error(`opening layer too small: ${b.itemId}`);
    l.qty = round6(l.qty + delta);
    l.originalQty = round6(l.originalQty + delta);
  }
  if (item.tracking === "batch") {
    const lots = batches.filter((x) => x.itemId === b.itemId && x.warehouseId === b.warehouseId && !x.sourceDocId && x.status === "available" && !(x.expiryDate && x.expiryDate < TODAY));
    let left = delta;
    for (const lot of lots.reverse()) {
      if (Math.abs(left) < 1e-9) break;
      const step = left > 0 ? left : Math.max(left, -lot.qty);
      lot.qty = round6(lot.qty + step);
      left = round6(left - step);
    }
    if (Math.abs(left) > 1e-9) throw new Error(`opening lots too small: ${b.itemId}`);
  }
  b.onHand = round6(target);
  if (item.costMethod === "fifo") {
    const ls = layers.filter((x) => x.itemId === b.itemId && x.warehouseId === b.warehouseId && x.qty > 1e-9);
    const q = ls.reduce((s, x) => s + x.qty, 0);
    if (q > 1e-9) b.avgCost = round6(ls.reduce((s, x) => s + x.qty * x.unitCost, 0) / q);
  }
}

// Unreserved stock for the walkthrough demo (§2.3): concentrate 50, orange 250, grade B 400 in م-خام.
const demoFree: Record<string, number> = { "itm-oconc": 50, "itm-orange": 250, "itm-orange-b": 400 };
// Mango pulp: the older n13b holds its share and only 60 kg are left for the urgent n15, which waits
// for the supplier (or for n13b to be unreserved).
const n15 = orders.find((o) => o.id === "po-n15")!;
n15.components.find((l) => l.itemId === "itm-mango-pulp")!.reservedQty = 60;
for (const b of balances) {
  const held = committed(orders, b.itemId, b.warehouseId);
  const notIssuable = batches.filter((x) => x.itemId === b.itemId && x.warehouseId === b.warehouseId && (x.status === "locked" || (x.expiryDate && x.expiryDate < TODAY))).reduce((s, x) => s + x.qty, 0);
  if (b.itemId in demoFree && b.warehouseId === RAW) adjustOpening(b, held + demoFree[b.itemId]);
  else if (b.itemId === "itm-mango-pulp") adjustOpening(b, held + notIssuable);
  else if (b.onHand < held + notIssuable) adjustOpening(b, held + notIssuable);
}

const out = orders.map((o) => ({ ...o, components: o.components.map((l) => ({ ...l, reservedQty: round6(l.reservedQty) })) }));
write("mock-data/manufacturing/production-orders.json", out);
write("mock-data/inventory/balances.json", balances.sort((a, b) => (a.warehouseId + a.itemId).localeCompare(b.warehouseId + b.itemId)));
write("mock-data/inventory/batches.json", batches.filter((b) => b.qty > 1e-9 || b.sourceDocId));
write("mock-data/inventory/cost-layers.json", layers);
write("mock-data/inventory/goods-issues.json", world.issues);
write("mock-data/inventory/goods-receipts.json", world.receipts);
write("mock-data/manufacturing/confirmations.json", world.confirmations);
write("mock-data/manufacturing/closings.json", world.closings);
// The walkthrough sale (§3.3 ⑨): 300 cans of batch B-1215 on 15/12 at the planned 3.319 — used when the demo order is closed.
sales.push({ id: `sale-${sales.length + 1}`, number: "SI-2026-000412", date: "2026-12-15", customer: "أسواق المنصور", itemId: "itm-oj250", batchCode: "B-1215", qty: 300, unitCost: 3.319, amount: 995.7 });
write("mock-data/reference/sales.json", sales);

const prior = read<AuditEntry[]>("mock-data/audit.json").filter((e) => !["productionOrder", "goodsIssue", "goodsReceipt", "confirmation", "closing"].includes(e.entity));
write("mock-data/audit.json", [...prior, ...audit].sort((a, b) => a.at.localeCompare(b.at)));

const byStatus = orders.reduce<Record<string, number>>((m, o) => ((m[o.status] = (m[o.status] ?? 0) + 1), m), {});
console.log(`${orders.length} orders`, byStatus, `${world.issues.length} issues, ${world.receipts.length} receipts, ${world.confirmations.length} confirmations, ${world.closings.length} closings, ${sales.length} sales`);
for (const c of world.closings) console.log(c.number, orders.find((o) => o.id === c.productionOrderId)!.number, c.costMethod, c.actualOverhead, c.wipBeforeClose, c.variances.filter((v) => v.amount).map((v) => `${v.category}:${v.amount}`).join(' '), c.settlement.inventoryShare, c.settlement.cogsShare);
for (const o of orders) console.log(o.number, o.id, o.status, o.qty, o.plannedCost?.totals.total ?? "-", o.plannedCost?.unitCost ?? "-");
console.log("oconc layers", layers.filter((l) => l.itemId === "itm-oconc").map((l) => [l.id, l.qty, l.unitCost]));
console.log("balances", balances.filter((b) => ["itm-oconc", "itm-orange", "itm-orange-b", "itm-sugar", "itm-mango-pulp", "itm-oj250"].includes(b.itemId)).map((b) => [b.itemId, b.warehouseId, b.onHand, b.avgCost]));
