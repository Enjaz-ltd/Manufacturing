/**
 * Production order closing (spec-closing §4): CL-1 … CL-12, RO-1, RO-2 and journal map entries 5a–5d.
 * Closing applies the actual overhead, takes the order's WIP balance, splits it into nine variance
 * categories, expenses the abnormal scrap and settles the rest by the product's cost method:
 * standard → one variance account per category; average / FIFO → inventory share and cost-of-sales share.
 * WIP of the order ends at zero. Validation first; nothing changes when a rule is broken (StockError).
 * Pure TypeScript, no React.
 */
import type { JournalEntry, JournalLine } from "@/lib/types/inventory";
import type {
  ClosingCostRow,
  ClosingOverheadLine,
  ClosingSettlement,
  ClosingStockAdjustment,
  ClosingVariance,
  ManufacturingSettings,
  OperationConfirmation,
  OrderComponent,
  OverheadRate,
  ProductionOrder,
  ProductionOrderClosing,
  VarianceCategory,
  VarianceDetail,
  WipMovement,
} from "@/lib/types/manufacturing";
import type { Item, SaleRecord } from "@/lib/types/reference";
import { balanceOf, round2 } from "./costing";
import { convert, round6 } from "./explode";
import { BASES, computeOverhead, type OverheadWorkOrderBase } from "./overhead";
import { reverseJournal } from "./posting";
import type { ConfContext, ConfWorld } from "./confirmation";
import { StockError, type PostResult, type StockMeta } from "./stock-docs";

const EPS = 1e-9;

/** Cost of sales (walkthrough §1) — not a manufacturing setting. */
export const COGS_ACCOUNT = "5110";

export interface ClosingWorld extends ConfWorld {
  closings: ProductionOrderClosing[];
}

export interface ClosingContext extends ConfContext {
  rates: OverheadRate[];
  sales: SaleRecord[];
  organizationId: string;
  /** Orders without operations (CL-11) */
  defaultCostCenterId: string;
}

export const CLOSE_MSG = {
  status: "حالة الأمر ليست مُنتَجاً",
  period: (p: string) => `الفترة ${p} مغلقة`,
  noPeriod: (d: string) => `لا فترة محاسبية للتاريخ ${d}`,
  beforeLast: (d: string) => `التاريخ يسبق آخر حركة على الأمر (${d})`,
  excess: (item: string, qty: number) => `مواد زائدة لم تُرجع: ${item} — ${qty} فوق المستهدف (تظهر انحراف كمية)`,
  subOpen: (n: string) => `أمر فرعي لم يُغلق بعد: ${n}`,
  notClosing: "مستند الإغلاق غير موجود",
  corrected: "مستند الإغلاق مُصحَّح مسبقاً (أُعيد فتح الأمر)",
  isCorrection: "مستند التصحيح لا يُصحَّح",
  notClosed: "الأمر ليس مغلقاً",
  reopenPeriod: (p: string) => `فترة مستند الإغلاق (${p}) مقفلة: لا إعادة فتح`,
} as const;

export const CLOSE_POST_MSG = {
  wip: "إنتاج تحت التشغيل",
  overhead: (name: string) => `تحميل فعلي: ${name}`,
  scrap: "هالك غير طبيعي",
  variance: (cat: string) => `انحراف: ${cat}`,
  inventory: "تسوية تكلفة المخزون",
  cogs: "تسوية تكلفة المبيعات",
} as const;

export const VARIANCE_ORDER: VarianceCategory[] = ["materialQty", "materialPrice", "substitution", "resourceUsage", "resourcePrice", "overhead", "scrap", "outputPrice", "other"];

// ---- helpers ---------------------------------------------------------------

const orderOf = (world: ConfWorld, id: string) => world.orders.find((o) => o.id === id);
const itemOf = (ctx: ClosingContext, id: string) => ctx.items.find((i) => i.id === id);
const sign = (d: { isCorrection: boolean }) => (d.isCorrection ? -1 : 1);
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

/** Closing documents of an order that are in force (not reopened, not reopen corrections). */
export const liveClosing = (world: Pick<ClosingWorld, "closings">, orderId: string) => world.closings.find((c) => c.productionOrderId === orderId && !c.isCorrection && !c.correctedById) ?? null;

/** WIP movements of an order from the journals of its documents (CL-5). */
export function orderWip(world: ClosingWorld | ConfWorld, ctx: { settings: Pick<ManufacturingSettings, "wipAccount"> }, orderId: string): { movements: WipMovement[]; balance: number } {
  const wip = ctx.settings.wipAccount;
  const net = (j: JournalEntry) => round2(j.lines.filter((l) => l.account === wip).reduce((s, l) => s + l.debit - l.credit, 0));
  const movements: WipMovement[] = [
    ...world.issues
      .filter((g) => g.productionOrderId === orderId)
      .map((g) => ({
        docType: "goodsIssue" as const,
        docId: g.id,
        number: g.number,
        date: g.date,
        at: g.postedAt,
        rank: g.triggeredBy ? 2 : 0,
        amount: net(g.journal),
      })),
    ...world.receipts
      .filter((r) => r.productionOrderId === orderId)
      .map((r) => ({
        docType: "goodsReceipt" as const,
        docId: r.id,
        number: r.number,
        date: r.date,
        at: r.postedAt,
        rank: 3,
        amount: net(r.journal),
      })),
    ...world.confirmations
      .filter((c) => c.productionOrderId === orderId)
      .map((c) => ({
        docType: "confirmation" as const,
        docId: c.id,
        number: c.number,
        date: c.date,
        at: c.postedAt,
        rank: 1,
        amount: net(c.journal),
      })),
  ]
    // Posting order; documents posted together (FC-1): issue, confirmation, its backflush, receipt.
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.at !== b.at ? a.at.localeCompare(b.at) : a.rank - b.rank))
    .map((m) => ({ docType: m.docType, docId: m.docId, number: m.number, date: m.date, amount: m.amount }));
  const closings = "closings" in world ? world.closings.filter((c) => c.productionOrderId === orderId) : [];
  const closed = sum(closings.map((c) => net(c.journal)));
  return {
    movements,
    balance: round2(sum(movements.map((m) => m.amount)) + closed),
  };
}

/** Last movement date of an order's documents. */
export function lastMovementDate(world: ConfWorld, orderId: string): string | null {
  const dates = [
    ...world.issues.filter((g) => g.productionOrderId === orderId).map((g) => g.date),
    ...world.receipts.filter((r) => r.productionOrderId === orderId).map((r) => r.date),
    ...world.confirmations.filter((c) => c.productionOrderId === orderId).map((c) => c.date),
  ].sort();
  return dates.length ? dates[dates.length - 1] : null;
}

/** Net actual quantity (line unit) and amount of each order line, from its issues and returns. */
function lineActuals(world: ConfWorld, orderId: string): Map<string, { qty: number; amount: number }> {
  const map = new Map<string, { qty: number; amount: number }>();
  const add = (lineId: string, qty: number, amount: number) => {
    const a = map.get(lineId) ?? { qty: 0, amount: 0 };
    map.set(lineId, {
      qty: round6(a.qty + qty),
      amount: round2(a.amount + amount),
    });
  };
  for (const g of world.issues.filter((x) => x.productionOrderId === orderId)) for (const l of g.lines) add(l.componentLineId, sign(g) * l.qty, sign(g) * l.amount);
  for (const r of world.receipts.filter((x) => x.productionOrderId === orderId && x.kind === "component_return"))
    for (const l of r.lines) if (l.componentLineId) add(l.componentLineId, -sign(r) * l.qty, -sign(r) * l.amount);
  return map;
}

/** Actual resources and bases per work order from the confirmations (corrections negative). */
function workOrderActuals(o: ProductionOrder, confs: OperationConfirmation[]) {
  return o.workOrders.map((wo) => {
    const cs = confs.filter((c) => c.workOrderSeq === wo.seq);
    const s = (f: (c: OperationConfirmation) => number) => round6(cs.reduce((t, c) => t + sign(c) * f(c), 0));
    const laborPH = s((c) => c.laborH + (c.setupH + c.cleanupH) * c.defaultWorkers);
    const machineH = s((c) => c.machineH + c.setupH + c.cleanupH);
    return {
      seq: wo.seq,
      workCenterId: wo.workCenterId,
      laborCost: round2(s((c) => c.laborAmount)),
      machineCost: round2(s((c) => c.machineAmount)),
      laborHours: laborPH,
      machineHours: machineH,
    };
  });
}

/** Proportional or fixed BOM line (fixed quantities and phantom children stay as they are). */
function isFixedLine(ctx: ClosingContext, o: ProductionOrder, l: OrderComponent): boolean {
  const bom = ctx.boms.find((b) => b.id === o.bomId);
  return !!bom?.components.find((c) => c.id === l.bomComponentId && c.isFixedQty) && !l.fromPhantom.length;
}

export interface CloseCondition {
  key: "status" | "drafts" | "period" | "date";
  ok: boolean;
  message: string | null;
}

/** CL-1: the conditions, each passed or failed (the permission is checked by the screen). */
export function closeConditions(world: ConfWorld, ctx: ClosingContext, orderId: string, date: string): CloseCondition[] {
  const o = orderOf(world, orderId);
  const period = ctx.periods?.find((p) => p.id === date.slice(0, 7));
  const last = lastMovementDate(world, orderId);
  return [
    {
      key: "status",
      ok: o?.status === "produced",
      message: o?.status === "produced" ? null : CLOSE_MSG.status,
    },
    // Every manufacturing document is posted directly: there are no drafts to wait for.
    { key: "drafts", ok: true, message: null },
    {
      key: "period",
      ok: !ctx.periods || period?.status === "open",
      message: !ctx.periods || period?.status === "open" ? null : period ? CLOSE_MSG.period(period.name) : CLOSE_MSG.noPeriod(date),
    },
    {
      key: "date",
      ok: !last || date >= last,
      message: !last || date >= last ? null : CLOSE_MSG.beforeLast(last),
    },
  ];
}

/** CL-2: warnings that do not block. */
export function closeWarnings(world: ConfWorld, ctx: ClosingContext, orderId: string): string[] {
  const o = orderOf(world, orderId);
  if (!o) return [];
  const out: string[] = [];
  const f = targetFactor(o);
  const actual = lineActuals(world, orderId);
  for (const l of o.components.filter((x) => !x.substituteForLineId && !x.isUnplanned)) {
    const covered = coveredOf(o, l, actual);
    const target = isFixedLine(ctx, o, l) ? l.plannedQty : round6(l.plannedQty * f);
    if (covered > target + 1e-6) out.push(CLOSE_MSG.excess(itemOf(ctx, l.itemId)?.name ?? l.itemId, round6(covered - target)));
  }
  for (const c of world.orders.filter((x) => x.parentOrderId === o.id && x.status !== "closed" && x.status !== "cancelled")) out.push(CLOSE_MSG.subOpen(c.number));
  return out;
}

/** Good received + scrap of all operations; the planned production includes the planned product scrap. */
function targetFactor(o: ProductionOrder): number {
  const scrap = o.workOrders.reduce((s, w) => s + w.actual.scrap, 0);
  const planned = o.qty * (1 + (o.rules?.productScrapPct ?? 0) / 100);
  return planned > EPS ? round6((o.receivedQty + scrap) / planned) : 0;
}

/** Equivalent quantity of an original line covered by itself and its substitutes (line unit). */
function coveredOf(o: ProductionOrder, l: OrderComponent, actual: Map<string, { qty: number; amount: number }>): number {
  let q = actual.get(l.id)?.qty ?? 0;
  for (const s of o.components.filter((x) => x.substituteForLineId === l.id)) {
    const eq = l.substitutes.find((x) => x.itemId === s.itemId)?.equivalentQty || 1;
    q += (actual.get(s.id)?.qty ?? 0) / eq;
  }
  return round6(q);
}

// ---- computation -----------------------------------------------------------

export type ClosingCalc = Omit<ProductionOrderClosing, "id" | "number" | "postedAt" | "postedBy" | "journal" | "isCorrection" | "correctsId" | "correctedById" | "notes"> & {
  journalLines: JournalLine[];
};

/** CL-4 … CL-11 on the current state, without changing anything. */
export function computeClosing(world: ConfWorld, ctx: ClosingContext, orderId: string, date: string): ClosingCalc {
  const o = orderOf(world, orderId)!;
  const pc = o.plannedCost!;
  const product = itemOf(ctx, o.productItemId);
  const method = (product?.costMethod ?? "average") as ClosingSettlement["method"];
  const wcOf = (id: string) => ctx.workCenters.find((w) => w.id === id);
  const lastWo = o.workOrders[o.workOrders.length - 1];
  const lastCc = (lastWo && wcOf(lastWo.workCenterId)?.costCenterId) || ctx.defaultCostCenterId;
  const f = targetFactor(o);
  const scrapQty = round6(o.workOrders.reduce((s, w) => s + w.actual.scrap, 0));
  const targetQty = round6(o.receivedQty + scrapQty);

  // ---- materials (CL-6: quantity, price, substitution)
  const actual = lineActuals(world, orderId);
  const plannedUnit = new Map(pc.materials.map((m) => [m.lineId, m.qty > EPS ? m.amount / m.qty : m.unitCost]));
  const qtyDetails: VarianceDetail[] = [];
  const priceDetails: VarianceDetail[] = [];
  const subDetails: VarianceDetail[] = [];
  let targetMaterials = 0;
  for (const l of o.components.filter((x) => !x.substituteForLineId)) {
    const own = actual.get(l.id) ?? { qty: 0, amount: 0 };
    if (l.isUnplanned) {
      // Not in the plan: its whole cost is a quantity variance.
      if (Math.abs(own.amount) > EPS)
        qtyDetails.push({
          itemId: l.itemId,
          workCenterId: null,
          resource: null,
          actual: own.qty,
          target: 0,
          amount: own.amount,
          costCenterId: lastCc,
        });
      continue;
    }
    const unit = plannedUnit.get(l.id) ?? 0;
    const target = isFixedLine(ctx, o, l) ? l.plannedQty : round6(l.plannedQty * f);
    targetMaterials += target * unit;
    const covered = coveredOf(o, l, actual);
    const qtyVar = round2((covered - target) * unit);
    const priceVar = round2(own.amount - own.qty * unit);
    qtyDetails.push({
      itemId: l.itemId,
      workCenterId: null,
      resource: null,
      actual: covered,
      target,
      amount: qtyVar,
      costCenterId: lastCc,
    });
    if (Math.abs(priceVar) > 0.004)
      priceDetails.push({
        itemId: l.itemId,
        workCenterId: null,
        resource: null,
        actual: own.qty,
        target: null,
        amount: priceVar,
        costCenterId: lastCc,
      });
    for (const s of o.components.filter((x) => x.substituteForLineId === l.id)) {
      const a = actual.get(s.id) ?? { qty: 0, amount: 0 };
      const eq = l.substitutes.find((x) => x.itemId === s.itemId)?.equivalentQty || 1;
      const v = round2(a.amount - (a.qty / eq) * unit);
      subDetails.push({
        itemId: s.itemId,
        workCenterId: null,
        resource: null,
        actual: a.qty,
        target: round6(a.qty / eq),
        amount: v,
        costCenterId: lastCc,
      });
    }
  }
  targetMaterials = round2(targetMaterials);
  const actualMaterials = sum([...actual.values()].map((a) => a.amount));

  // ---- resources (CL-6: usage at the planned rate, price = actual hours × (fixed − planned rate))
  const confs = world.confirmations.filter((c) => c.productionOrderId === orderId);
  const woActual = workOrderActuals(o, confs);
  const usageDetails: VarianceDetail[] = [];
  const rateDetails: VarianceDetail[] = [];
  let targetLabor = 0;
  let targetMachine = 0;
  const targetBases: OverheadWorkOrderBase[] = [];
  const plannedBases: OverheadWorkOrderBase[] = [];
  for (const wo of o.workOrders) {
    const r = pc.resources.find((x) => x.seq === wo.seq) ?? {
      runLabor: 0,
      runMachine: 0,
      setupLabor: 0,
      setupMachine: 0,
    };
    const rate = pc.plannedRates.find((x) => x.workCenterId === wo.workCenterId) ?? { laborRatePerHour: 0, machineRatePerHour: 0 };
    const a = woActual.find((x) => x.seq === wo.seq)!;
    const cc = wcOf(wo.workCenterId)?.costCenterId ?? lastCc;
    const tLabor = round2(r.runLabor * f + r.setupLabor);
    const tMachine = round2(r.runMachine * f + r.setupMachine);
    targetLabor += tLabor;
    targetMachine += tMachine;
    const hours = (amount: number, perHour: number) => (perHour > EPS ? round6(amount / perHour) : 0);
    targetBases.push({
      seq: wo.seq,
      workCenterId: wo.workCenterId,
      laborCost: tLabor,
      machineCost: tMachine,
      laborHours: hours(tLabor, rate.laborRatePerHour),
      machineHours: hours(tMachine, rate.machineRatePerHour),
    });
    plannedBases.push({
      seq: wo.seq,
      workCenterId: wo.workCenterId,
      laborCost: r.runLabor + r.setupLabor,
      machineCost: r.runMachine + r.setupMachine,
      laborHours: hours(r.runLabor + r.setupLabor, rate.laborRatePerHour),
      machineHours: hours(r.runMachine + r.setupMachine, rate.machineRatePerHour),
    });
    for (const [resource, actualH, actualAmt, target, perHour] of [
      ["labor", a.laborHours, a.laborCost, tLabor, rate.laborRatePerHour],
      ["machine", a.machineHours, a.machineCost, tMachine, rate.machineRatePerHour],
    ] as const) {
      const atPlanned = round2(actualH * perHour);
      const usage = round2(atPlanned - target);
      const price = round2(actualAmt - atPlanned);
      if (Math.abs(usage) > 0.004)
        usageDetails.push({
          itemId: null,
          workCenterId: wo.workCenterId,
          resource,
          actual: actualH,
          target: hours(target, perHour),
          amount: usage,
          costCenterId: cc,
        });
      if (Math.abs(price) > 0.004)
        rateDetails.push({
          itemId: null,
          workCenterId: wo.workCenterId,
          resource,
          actual: actualH,
          target: null,
          amount: price,
          costCenterId: cc,
        });
    }
  }
  targetLabor = round2(targetLabor);
  targetMachine = round2(targetMachine);
  const actualLabor = sum(woActual.map((w) => w.laborCost));
  const actualMachine = sum(woActual.map((w) => w.machineCost));

  // ---- actual overhead (CL-4) at the rules active now, on the actual bases
  const actualOverheadLines: ClosingOverheadLine[] = computeOverhead(ctx.rates, {
    organizationId: ctx.organizationId,
    product,
    workOrders: woActual,
    materialCost: actualMaterials,
    producedQty: o.receivedQty,
  })
    .sort((a, b) => BASES.indexOf(a.basis) - BASES.indexOf(b.basis))
    .map((l) => ({
      rateId: l.rateId,
      code: l.code,
      name: l.name,
      basis: l.basis,
      rate: l.rate,
      baseAmount: l.baseAmount,
      amount: l.amount,
      absorptionAccount: l.absorptionAccount,
      costCenterId: l.costCenterId ?? lastCc,
    }));
  const actualOverhead = sum(actualOverheadLines.map((l) => l.amount));

  // Target overhead: each planned line scaled by its basis (target base ÷ planned base).
  const basisTotal = (bases: OverheadWorkOrderBase[], k: keyof Omit<OverheadWorkOrderBase, "seq" | "workCenterId">) => bases.reduce((s, b) => s + b[k], 0);
  const ratioOf = (basis: string) => {
    const k = basis === "labor_cost" ? "laborCost" : basis === "machine_cost" ? "machineCost" : basis === "labor_hours" ? "laborHours" : basis === "machine_hours" ? "machineHours" : null;
    if (k) {
      const p = basisTotal(plannedBases, k);
      return p > EPS ? basisTotal(targetBases, k) / p : 0;
    }
    if (basis === "material_cost") return pc.totals.materials > EPS ? targetMaterials / pc.totals.materials : 0;
    if (basis === "produced_qty") return f;
    return 1;
  };
  const targetOverhead = sum(pc.overheadLines.map((l) => l.amount * ratioOf(l.basis)));
  const overheadDetails: VarianceDetail[] = [];
  const overheadIds = new Set([...pc.overheadLines.map((l) => l.code), ...actualOverheadLines.map((l) => l.code)]);
  for (const code of overheadIds) {
    const p = pc.overheadLines.find((l) => l.code === code);
    const a = actualOverheadLines.find((l) => l.code === code);
    const amt = round2((a?.amount ?? 0) - (p ? p.amount * ratioOf(p.basis) : 0));
    if (Math.abs(amt) > 0.004)
      overheadDetails.push({
        itemId: null,
        workCenterId: null,
        resource: null,
        actual: a?.amount ?? 0,
        target: p ? round2(p.amount * ratioOf(p.basis)) : 0,
        amount: amt,
        costCenterId: lastCc,
      });
  }

  // ---- WIP (CL-5)
  const { movements, balance } = orderWip(world, ctx, orderId);
  const wipBeforeOverhead = balance;
  const wipBeforeClose = round2(balance + actualOverhead);

  // ---- scrap (CL-6 / CL-7): units scrapped above the planned product scrap × planned unit cost
  const allowed = o.qty * ((o.rules?.productScrapPct ?? 0) / 100);
  const abnormalUnits = Math.max(0, round6(scrapQty - allowed));
  const scrap = round2(abnormalUnits * pc.unitCost);

  // ---- output price (standard only): received × (planned unit − standard)
  const productReceipts = world.receipts.filter((r) => r.productionOrderId === orderId && r.kind === "production_receipt");
  const receivedValue = sum(productReceipts.flatMap((r) => r.lines.filter((l) => l.role === "product").map((l) => sign(r) * l.amount)));
  const byProductValue = sum(productReceipts.flatMap((r) => r.lines.filter((l) => l.role === "by_product").map((l) => sign(r) * l.amount)));
  const outputPrice = method === "standard" ? round2(o.receivedQty * pc.unitCost - receivedValue) : 0;

  const variances: ClosingVariance[] = [];
  const push = (category: VarianceCategory, details: VarianceDetail[], amount = sum(details.map((d) => d.amount))) =>
    variances.push({
      category,
      amount,
      details: details.filter((d) => Math.abs(d.amount) > 0.004),
    });
  push("materialQty", qtyDetails);
  push("materialPrice", priceDetails);
  push("substitution", subDetails);
  push("resourceUsage", usageDetails);
  push("resourcePrice", rateDetails);
  push("overhead", overheadDetails, round2(actualOverhead - targetOverhead));
  push(
    "scrap",
    scrap
      ? [
          {
            itemId: o.productItemId,
            workCenterId: lastWo?.workCenterId ?? null,
            resource: null,
            actual: scrapQty,
            target: round6(allowed),
            amount: scrap,
            costCenterId: lastCc,
          },
        ]
      : [],
    scrap,
  );
  push(
    "outputPrice",
    outputPrice
      ? [
          {
            itemId: o.productItemId,
            workCenterId: null,
            resource: null,
            actual: o.receivedQty,
            target: null,
            amount: outputPrice,
            costCenterId: lastCc,
          },
        ]
      : [],
    outputPrice,
  );
  const other = round2(wipBeforeClose - sum(variances.map((v) => v.amount)));
  push(
    "other",
    Math.abs(other) > 0.004
      ? [
          {
            itemId: null,
            workCenterId: null,
            resource: null,
            actual: null,
            target: null,
            amount: other,
            costCenterId: lastCc,
          },
        ]
      : [],
    other,
  );

  // ---- cost table (§8.4): planned / target / actual
  const bpPlanned = pc.totals.byProducts;
  const row = (key: ClosingCostRow["key"], planned: number, target: number, act: number): ClosingCostRow => ({
    key,
    planned: round2(planned),
    target: round2(target),
    actual: round2(act),
    variance: round2(act - target),
  });
  const rows = [
    row("materials", pc.totals.materials, targetMaterials, actualMaterials),
    row("labor", pc.totals.labor, targetLabor, actualLabor),
    row("machine", pc.totals.machine, targetMachine, actualMachine),
    row("overhead", pc.totals.overhead, targetOverhead, actualOverhead),
    row("byProducts", -bpPlanned, -bpPlanned * f, -byProductValue),
  ];
  const costRows = [...rows, row("total", sum(rows.map((r) => r.planned)), sum(rows.map((r) => r.target)), sum(rows.map((r) => r.actual)))];

  // ---- settlement (CL-7 … CL-10)
  const remainder = round2(wipBeforeClose - scrap);
  const settlement = settle(world, ctx, o, method, variances, remainder, scrap, date, lastCc);

  // ---- journal 5a–5d
  const wip = ctx.settings.wipAccount;
  const lines: JournalLine[] = [];
  const signed = (account: string, amount: number, memo: string, costCenterId?: string | null) => {
    if (Math.abs(amount) < 0.005) return;
    lines.push({
      account,
      debit: amount > 0 ? round2(amount) : 0,
      credit: amount < 0 ? round2(-amount) : 0,
      memo,
      ...(costCenterId ? { costCenterId } : {}),
    });
  };
  if (actualOverhead) {
    signed(wip, actualOverhead, CLOSE_POST_MSG.wip);
    for (const l of actualOverheadLines) signed(l.absorptionAccount, -l.amount, CLOSE_POST_MSG.overhead(l.name), l.costCenterId);
  }
  if (scrap) {
    signed(ctx.settings.scrapAccount, scrap, CLOSE_POST_MSG.scrap, lastCc);
    signed(wip, -scrap, CLOSE_POST_MSG.scrap);
  }
  if (Math.abs(remainder) >= 0.005) {
    for (const l of settlement.standardLines) signed(l.account, l.amount, CLOSE_POST_MSG.variance(l.category), l.costCenterId);
    if (settlement.inventoryShare) signed(ctx.warehouses.find((w) => w.id === o.receiptWarehouseId)?.inventoryAccount ?? "—", settlement.inventoryShare, CLOSE_POST_MSG.inventory);
    if (settlement.cogsShare) signed(COGS_ACCOUNT, settlement.cogsShare, CLOSE_POST_MSG.cogs);
    signed(wip, -remainder, CLOSE_POST_MSG.wip);
  }

  return {
    date,
    productionOrderId: o.id,
    productItemId: o.productItemId,
    costMethod: method,
    receivedQty: o.receivedQty,
    scrapQty,
    targetQty,
    actualOverheadLines,
    actualOverhead,
    wipMovements: movements,
    wipBeforeOverhead,
    wipBeforeClose,
    costRows,
    variances,
    settlement,
    warnings: closeWarnings(world, ctx, orderId),
    journalLines: lines,
  };
}

/** Quantity of the order's batches sold up to the closing date (sales placeholder). */
function soldOf(world: ConfWorld, ctx: ClosingContext, o: ProductionOrder, date: string): number {
  const codes = new Set<string>();
  for (const r of world.receipts.filter((x) => x.productionOrderId === o.id && x.kind === "production_receipt" && !x.isCorrection && !x.correctedById))
    for (const l of r.lines.filter((x) => x.role === "product"))
      for (const b of l.batches) {
        const bt = world.batches.find((x) => x.id === b.batchId);
        if (bt) codes.add(bt.code);
      }
  return round6(ctx.sales.filter((s) => s.itemId === o.productItemId && codes.has(s.batchCode) && s.date <= date).reduce((t, s) => t + s.qty, 0));
}

function settle(
  world: ConfWorld,
  ctx: ClosingContext,
  o: ProductionOrder,
  method: ClosingSettlement["method"],
  variances: ClosingVariance[],
  remainder: number,
  scrap: number,
  date: string,
  lastCc: string,
): ClosingSettlement {
  const base: ClosingSettlement = {
    method,
    scrap,
    remainder,
    receivedQty: o.receivedQty,
    soldQty: 0,
    stockQty: 0,
    inventoryShare: 0,
    cogsShare: 0,
    standardLines: [],
    adjustment: null,
  };
  if (Math.abs(remainder) < 0.005) return base;
  const accountOf = (c: VarianceCategory) => ctx.settings.variance[c as keyof typeof ctx.settings.variance] ?? ctx.settings.variance.other;

  // CL-8 (and an order that received nothing): every category to its account, per cost center.
  if (method === "standard" || o.receivedQty <= EPS) {
    const map = new Map<
      string,
      {
        category: VarianceCategory;
        account: string;
        amount: number;
        costCenterId: string | null;
      }
    >();
    for (const v of variances.filter((x) => x.category !== "scrap")) {
      const parts = v.details.length ? v.details : [{ amount: v.amount, costCenterId: lastCc }];
      const covered = sum(parts.map((p) => p.amount));
      const rest = round2(v.amount - covered);
      for (const p of [...parts, ...(Math.abs(rest) > 0.004 ? [{ amount: rest, costCenterId: lastCc }] : [])]) {
        const k = `${v.category}|${p.costCenterId}`;
        const e = map.get(k) ?? {
          category: v.category,
          account: accountOf(v.category),
          amount: 0,
          costCenterId: p.costCenterId,
        };
        e.amount = round2(e.amount + p.amount);
        map.set(k, e);
      }
    }
    const standardLines = [...map.values()].filter((l) => Math.abs(l.amount) > 0.004);
    // Rounding lands on "other" so the lines always equal the remainder.
    const diff = round2(remainder - sum(standardLines.map((l) => l.amount)));
    if (Math.abs(diff) > 0.004)
      standardLines.push({
        category: "other",
        account: accountOf("other"),
        amount: diff,
        costCenterId: lastCc,
      });
    return { ...base, standardLines };
  }

  // CL-9: average / FIFO — the share of the quantity still in stock adjusts its cost, the rest goes to cost of sales.
  const item = ctx.items.find((i) => i.id === o.productItemId) as Item;
  const factor = convert(item, 1, o.uomId, item.baseUomId) || 1;
  const soldQty = Math.min(o.receivedQty, soldOf(world, ctx, o, date));
  let inStock = round6(o.receivedQty - soldQty);
  const layers: ClosingStockAdjustment["layers"] = [];
  if (method === "fifo") {
    const ids = world.receipts
      .filter((r) => r.productionOrderId === o.id && r.kind === "production_receipt" && !r.isCorrection && !r.correctedById)
      .flatMap((r) => r.lines.filter((l) => l.role === "product").flatMap((l) => l.layers.map((u) => u.layerId)));
    const live = world.layers.filter((l) => ids.includes(l.id) && l.qty > EPS);
    inStock = Math.min(inStock, round6(live.reduce((s, l) => s + l.qty, 0) / factor));
    for (const l of live) layers.push({ layerId: l.id, qty: l.qty, unitDelta: 0 });
  } else {
    const b = world.balances.find((x) => x.itemId === o.productItemId && x.warehouseId === o.receiptWarehouseId);
    inStock = Math.min(inStock, Math.max(0, round6((b?.onHand ?? 0) / factor)));
  }
  const inventoryShare = round2((remainder * inStock) / o.receivedQty);
  const cogsShare = round2(remainder - inventoryShare);
  let adjustment: ClosingStockAdjustment | null = null;
  if (Math.abs(inventoryShare) >= 0.005) {
    if (method === "fifo") {
      const qty = layers.reduce((s, l) => s + l.qty, 0);
      for (const l of layers) l.unitDelta = qty > EPS ? round6(inventoryShare / qty) : 0;
    }
    adjustment = {
      itemId: o.productItemId,
      warehouseId: o.receiptWarehouseId,
      amount: inventoryShare,
      layers: method === "fifo" ? layers : [],
    };
  }
  return {
    ...base,
    soldQty,
    stockQty: inStock,
    inventoryShare,
    cogsShare,
    adjustment,
  };
}

/** Applies (or with −1 takes back) an inventory share: FIFO layers, else the moving average. */
function applyAdjustment(world: ConfWorld, a: ClosingStockAdjustment, dir: 1 | -1) {
  const b = balanceOf(world, a.itemId, a.warehouseId);
  if (a.layers.length) {
    for (const u of a.layers) {
      const l = world.layers.find((x) => x.id === u.layerId);
      if (l) l.unitCost = round6(l.unitCost + dir * u.unitDelta);
    }
    const live = world.layers.filter((l) => l.itemId === a.itemId && l.warehouseId === a.warehouseId && l.qty > EPS);
    const qty = live.reduce((s, l) => s + l.qty, 0);
    if (qty > EPS) b.avgCost = round6(live.reduce((s, l) => s + l.qty * l.unitCost, 0) / qty);
  } else if (b.onHand > EPS) {
    b.avgCost = round6(Math.max(0, b.onHand * b.avgCost + dir * a.amount) / b.onHand);
  }
}

// ---- posting ---------------------------------------------------------------

export interface ClosePreview {
  conditions: CloseCondition[];
  errors: string[];
  warnings: string[];
  calc: ClosingCalc | null;
}

/** The close dialog: conditions, warnings and the full calculation before "إغلاق". */
export function previewClose(world: ConfWorld, ctx: ClosingContext, orderId: string, date: string): ClosePreview {
  const conditions = closeConditions(world, ctx, orderId, date);
  const errors = conditions.filter((c) => !c.ok).map((c) => c.message!);
  const o = orderOf(world, orderId);
  const calc = o?.plannedCost && (o.status === "produced" || o.status === "closed") ? computeClosing(world, ctx, orderId, date) : null;
  return { conditions, errors, warnings: calc?.warnings ?? [], calc };
}

/** Closes a produced order: posts the closing document and its entry, adjusts the product's cost, WIP → 0. */
export function closeOrder(world: ClosingWorld, ctx: ClosingContext, orderId: string, meta: StockMeta, notes = ""): PostResult<ProductionOrderClosing> {
  const p = previewClose(world, ctx, orderId, meta.date);
  if (p.errors.length || !p.calc) throw new StockError(p.errors.length ? p.errors : [CLOSE_MSG.status]);
  const o = orderOf(world, orderId)!;
  const { journalLines, ...calc } = p.calc;
  const id = meta.newId("cls");
  const number = meta.nextNumber("closing");
  if (calc.settlement.adjustment) applyAdjustment(world, calc.settlement.adjustment, 1);
  const doc: ProductionOrderClosing = {
    ...calc,
    id,
    number,
    postedAt: meta.at,
    postedBy: meta.by,
    journal: {
      number: meta.nextNumber("journal"),
      date: meta.date,
      ref: o.number,
      lines: journalLines,
    },
    isCorrection: false,
    correctsId: null,
    correctedById: null,
    notes,
  };
  world.closings.push(doc);
  o.status = "closed";
  o.closedAt = meta.at;
  o.updatedAt = meta.at;
  return { doc, warnings: calc.warnings, moves: [], related: [] };
}

/** RO-1: why the closing cannot be reopened, or null. */
export function reopenBlocker(world: Pick<ClosingWorld, "closings" | "orders">, ctx: Pick<ClosingContext, "periods">, closingId: string): string | null {
  const c = world.closings.find((x) => x.id === closingId);
  if (!c) return CLOSE_MSG.notClosing;
  if (c.isCorrection) return CLOSE_MSG.isCorrection;
  if (c.correctedById) return CLOSE_MSG.corrected;
  if (world.orders.find((o) => o.id === c.productionOrderId)?.status !== "closed") return CLOSE_MSG.notClosed;
  const period = ctx.periods?.find((p) => p.id === c.date.slice(0, 7));
  if (ctx.periods && period?.status !== "open") return CLOSE_MSG.reopenPeriod(period?.name ?? c.date.slice(0, 7));
  return null;
}

/** RO-2: a correction of the closing reverses its entry, the actual overhead and the cost adjustment; the order is produced again. */
export function reopenOrder(world: ClosingWorld, ctx: Pick<ClosingContext, "periods">, closingId: string, meta: StockMeta, notes = ""): PostResult<ProductionOrderClosing> {
  const block = reopenBlocker(world, ctx, closingId);
  if (block) throw new StockError([block]);
  const c = world.closings.find((x) => x.id === closingId)!;
  const o = orderOf(world, c.productionOrderId)!;
  if (c.settlement.adjustment) applyAdjustment(world, c.settlement.adjustment, -1);
  const id = meta.newId("cls");
  const doc: ProductionOrderClosing = {
    ...structuredClone(plain(c)),
    id,
    number: meta.nextNumber("closing"),
    date: meta.date,
    postedAt: meta.at,
    postedBy: meta.by,
    journal: reverseJournal(c.journal, meta.nextNumber("journal"), meta.date),
    isCorrection: true,
    correctsId: c.id,
    correctedById: null,
    notes,
  };
  c.correctedById = id;
  world.closings.push(doc);
  o.status = "produced";
  o.closedAt = null;
  o.updatedAt = meta.at;
  return { doc, warnings: [], moves: [], related: [] };
}

/** immer drafts → plain objects before cloning. */
function plain<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** A reopen correction counts negative in totals. */
export const signedClosing = (c: ProductionOrderClosing) => (c.isCorrection ? -1 : 1);

/** Net variance of a closing without the scrap (favourable < 0). */
export const netVariance = (c: Pick<ProductionOrderClosing, "variances">) => round2(c.variances.filter((v) => v.category !== "scrap").reduce((s, v) => s + v.amount, 0));
