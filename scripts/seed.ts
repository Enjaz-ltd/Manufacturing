/**
 * Generates the production-order seed by running the engine on a scenario, so every
 * released/in-progress/produced/closed order is consistent with its BOM, rates and reservations.
 *
 *   npm run seed
 *
 * Writes:
 *   mock-data/manufacturing/production-orders.json
 *   mock-data/inventory/balances.json
 *   mock-data/audit.json (replaces its productionOrder entries)
 *
 * The walkthrough demo (1000 cans of orange juice) stays a draft, and the stock left unreserved for it
 * matches the walkthrough: concentrate 50 L, orange 250 kg, orange grade B 400 kg in م-خام.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Bom, ManufacturingSettings, OverheadRate, ProductionOrder, WorkCenter } from "@/lib/types/manufacturing";
import type { InventoryBalance } from "@/lib/types/inventory";
import type { AuditEntry } from "@/lib/types/common";
import type { Item, Uom } from "@/lib/types/reference";
import { emptyOrder, receiptWarehouseFor, releaseOrder, type ReleaseContext, type ReleaseMeta } from "@/lib/engine/release";
import { committed, releaseReservations, unreserveOrder } from "@/lib/engine/reservation";
import { round6 } from "@/lib/engine/explode";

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
  ["itm-oconc", RAW, 900],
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
const costOf = (id: string) => items.find((i) => i.id === id)?.currentCost ?? items.find((i) => i.id === id)?.standardCost ?? 0;
const balances: InventoryBalance[] = opening.map(([itemId, warehouseId, onHand]) => ({ itemId, warehouseId, onHand, avgCost: costOf(itemId) }));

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

const USERS = {
  plan: { userId: "u-plan", userName: "مصطفى العبيدي", role: "production_planner" },
  acc: { userId: "u-acc", userName: "زينب الربيعي", role: "accountant" },
  pstore: { userId: "u-pstore", userName: "رسل الخفاجي", role: "production_storekeeper" },
  mstore: { userId: "u-mstore", userName: "عمار الدليمي", role: "materials_storekeeper" },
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

const orders: ProductionOrder[] = [];
const audit: AuditEntry[] = [];
let seq = 0;
let auditSeq = 0;
const number = () => `MO-2026-${String(++seq).padStart(6, "0")}`;
const log = (orderId: string, action: keyof typeof LABEL, at: string, who: keyof typeof USERS, details?: string) =>
  audit.push({ id: `aud-po-${String(++auditSeq).padStart(3, "0")}`, entity: "productionOrder", entityId: orderId, action, label: LABEL[action], at, ...USERS[who], ...(details ? { details } : {}) } as AuditEntry);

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

/** Issue all manual lines and run the work orders as planned (first `upto` orders done). */
function execute(o: ProductionOrder, when: string, doneAll: boolean) {
  for (const l of o.components) {
    if (l.issueMethod === "manual" || doneAll) {
      l.issuedQty = l.plannedQty;
      const b = balances.find((x) => x.itemId === l.itemId && x.warehouseId === l.issueWarehouseId);
      if (b) b.onHand = round6(b.onHand - l.plannedQty * l.stockFactor);
      l.reservedQty = 0;
    }
  }
  o.workOrders.forEach((w, i) => {
    const done = doneAll || i === 0;
    const wc = ctx.workCenters.find((c) => c.id === w.workCenterId)!;
    const setupShare = wc.setupMinutes + wc.cleanupMinutes ? wc.setupMinutes / (wc.setupMinutes + wc.cleanupMinutes) : 0.5;
    w.status = done ? "done" : i === 1 ? "ready" : "waiting";
    if (done)
      w.actual = {
        good: o.qty,
        scrap: 0,
        runH: w.plannedRunH,
        machineH: w.plannedMachineH,
        setupH: round6(w.plannedSetupH * setupShare),
        cleanupH: round6(w.plannedSetupH * (1 - setupShare)),
      };
  });
  o.status = "in_progress";
  o.updatedAt = at(when, "10:00");
  log(o.id, "start", at(when, "10:00"), "mstore");
}

function receive(o: ProductionOrder, qty: number) {
  o.receivedQty = qty;
  const b = balances.find((x) => x.itemId === o.productItemId && x.warehouseId === o.receiptWarehouseId);
  if (b) b.onHand = round6(b.onHand + qty);
  else balances.push({ itemId: o.productItemId, warehouseId: o.receiptWarehouseId, onHand: qty, avgCost: o.plannedCost?.unitCost ?? 0 });
  for (const bp of o.byProducts) bp.receivedQty = round6(bp.plannedQty * (qty / o.qty));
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
    if (s.received) receive(o, Math.round(o.qty * s.received));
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
  if (o.status === "released") execute(o, o.plannedStart < from ? from : o.plannedStart, true);
  else for (const w of o.workOrders) w.status = "done";
  const last = o.workOrders[o.workOrders.length - 1];
  if (last) last.actual = { ...last.actual, good: o.qty - scrap, scrap };
  o.scrapQty = scrap;
  receive(o, o.qty - scrap);
  releaseReservations(orders, balances, o.id);
  o.status = "produced";
  o.producedAt = at(o.plannedEnd, "16:00");
  log(o.id, "produce", o.producedAt, "pstore");
  if (to === "closed") {
    o.status = "closed";
    o.closedAt = at(addDays(o.plannedEnd, 3), "12:00");
    log(o.id, "close", o.closedAt, "acc");
  }
}

function addDays(d: string, n: number): string {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

// ---- Scenario (chronological; "today" is 2026-12-15) --------------------
const OJ = "bom-oj250-1", OJ2 = "bom-oj250-2", MJ = "bom-mj250-2", AJ = "bom-aj1l-1", OC = "bom-oconc-1";
const steps: Step[] = [
  { key: "n01", bom: OC, receipt: RAW, qty: 300, date: "2026-11-02", start: "2026-11-02", end: "2026-11-02", to: "closed" },
  { key: "n02", bom: OJ, qty: 2000, date: "2026-11-03", start: "2026-11-04", end: "2026-11-05", sub: { "itm-oconc": 0 }, to: "closed", salesOrderRef: "SO-2026-000271" },
  { key: "n03", bom: MJ, qty: 1500, date: "2026-11-09", start: "2026-11-10", end: "2026-11-11", to: "closed", scrap: 12 },
  { key: "n04", bom: AJ, qty: 800, date: "2026-11-16", start: "2026-11-17", end: "2026-11-18", to: "closed" },
  { key: "n05", bom: OJ, qty: 600, date: "2026-11-20", start: "2026-11-23", end: "2026-11-24", to: "cancelled", notes: "طلبية فندق الرشيد أُجّلت إلى كانون الثاني" },
  { key: "n06", bom: OJ, qty: 1500, date: "2026-12-01", start: "2026-12-02", end: "2026-12-03", sub: { "itm-oconc": 150 }, to: "produced", scrap: 8 },
  { key: "n07", bom: MJ, qty: 1000, date: "2026-12-03", start: "2026-12-04", end: "2026-12-05", to: "produced" },
  { key: "n08", bom: MJ, qty: 800, date: "2026-12-05", start: "2026-12-08", end: "2026-12-09", to: "cancelled", cancelReleased: true },
  { key: "n09", bom: AJ, qty: 400, date: "2026-12-07", start: "2026-12-10", end: "2026-12-11", to: "released", notes: "متأخر: عطل في ماكنة نفخ القناني" },
  { key: "n10", bom: AJ, qty: 1200, date: "2026-12-09", start: "2026-12-10", end: "2026-12-17", to: "in_progress", received: 0.4 },
  { key: "n11", bom: OJ2, qty: 1200, date: "2026-12-11", start: "2026-12-12", end: "2026-12-15", sub: { "itm-oconc": 0 }, to: "in_progress", notes: "قائمة بديلة بلا سكر لطلبية المستشفى" },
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

for (const s of steps) run(s);

// ---- Final balances --------------------------------------------------------
// Unreserved stock for the walkthrough demo (§2.3): concentrate 50, orange 250, grade B 400 in م-خام.
const demoFree: Record<string, number> = { "itm-oconc": 50, "itm-orange": 250, "itm-orange-b": 400 };
for (const b of balances) {
  const held = committed(orders, b.itemId, b.warehouseId);
  if (b.itemId in demoFree && b.warehouseId === RAW) b.onHand = round6(held + demoFree[b.itemId]);
  else b.onHand = Math.max(round6(b.onHand), held);
  b.avgCost = costOf(b.itemId) || b.avgCost;
}
// Mango pulp: the older n13b holds its share and only 60 kg are left for the urgent n15, which waits
// for the supplier (or for n13b to be unreserved).
const n15 = orders.find((o) => o.id === "po-n15")!;
n15.components.find((l) => l.itemId === "itm-mango-pulp")!.reservedQty = 60;
balances.find((b) => b.itemId === "itm-mango-pulp")!.onHand = committed(orders, "itm-mango-pulp", COLD);

const out = orders.map((o) => ({ ...o, components: o.components.map((l) => ({ ...l, reservedQty: round6(l.reservedQty) })) }));
write("mock-data/manufacturing/production-orders.json", out);
write("mock-data/inventory/balances.json", balances.sort((a, b) => (a.warehouseId + a.itemId).localeCompare(b.warehouseId + b.itemId)));

const prior = read<AuditEntry[]>("mock-data/audit.json").filter((e) => e.entity !== "productionOrder");
write("mock-data/audit.json", [...prior, ...audit].sort((a, b) => a.at.localeCompare(b.at)));

const byStatus = orders.reduce<Record<string, number>>((m, o) => ((m[o.status] = (m[o.status] ?? 0) + 1), m), {});
console.log(`${orders.length} orders`, byStatus);
for (const o of orders) console.log(o.number, o.id, o.status, o.qty, o.plannedCost?.totals.total ?? "-", o.plannedCost?.unitCost ?? "-");
