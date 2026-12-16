/**
 * Operation confirmations (spec-confirmations §4): CF-1 … CF-11.
 * A confirmation charges labor and machine time at the work center's current rates (fixed on the
 * document), backflushes the components linked to its operation in proportion to the cumulative output,
 * posts Dr WIP / Cr labor absorption / Cr machine absorption, and moves the work orders and the order on.
 * Validation happens first; nothing changes when a rule is broken (StockError). Pure TypeScript.
 */
import type { JournalEntry, JournalLine } from "@/lib/types/inventory";
import type { ConfirmationEmployee, ConfirmationType, OperationConfirmation, ProductionOrder, QualityValues, WorkCenter, WorkOrder } from "@/lib/types/manufacturing";
import type { Employee, FiscalPeriod, QualityForm } from "@/lib/types/reference";
import { round2 } from "./costing";
import { round6 } from "./explode";
import { hasMovements } from "./orders";
import { reverseJournal } from "./posting";
import { isOpen, type ReservationMove } from "./reservation";
import {
  backflushDraft,
  checkIssue,
  correctIssue,
  issueCorrectionBlocker,
  postIssue,
  postReceipt,
  StockError,
  suggestIssue,
  suggestReceipt,
  type IssueCheck,
  type IssueDraft,
  type PostResult,
  type StockContext,
  type StockMeta,
  type StockWorld,
} from "./stock-docs";

const EPS = 1e-9;

export interface ConfWorld extends StockWorld {
  confirmations: OperationConfirmation[];
}

export interface ConfContext extends StockContext {
  workCenters: WorkCenter[];
  employees: Employee[];
  qualityForms: QualityForm[];
  periods?: FiscalPeriod[];
}

export interface ConfirmationDraft {
  orderId: string;
  workOrderSeq: number;
  date: string;
  type: ConfirmationType;
  goodQty: number;
  scrapQty: number;
  scrapReason?: string;
  setupH: number;
  machineH: number;
  cleanupH: number;
  employees: ConfirmationEmployee[];
  qualityResult?: QualityValues | null;
  notes?: string;
}

export const CONF_MSG = {
  orderNotOpen: "الأمر ليس مُطلقاً أو قيد التنفيذ",
  noWorkOrder: "أمر العمل غير موجود",
  waiting: "أمر العمل \"ينتظر\": لم تنتهِ العملية السابقة بعد",
  done: "أمر العمل منتهٍ: لا تأكيدات بعد التأكيد النهائي",
  period: (p: string) => `الفترة ${p} مغلقة`,
  negative: "الكميات والأوقات لا تكون سالبة",
  empty: "تأكيد فارغ: أدخل كمية أو وقتاً",
  overPrevious: (max: number) => `التراكمي (سليم + هالك) يتجاوز السليم التراكمي للعملية السابقة (${max})`,
  overOrder: (max: number) => `التراكمي (سليم + هالك) يتجاوز كمية الأمر مع نسبة الإنتاج الزائد (${max})`,
  cleanupFinal: "وقت التنظيف يُسجَّل في التأكيد النهائي فقط",
  quality: (field: string) => `نموذج الجودة غير مكتمل: ${field} (إلزامي للتأكيد النهائي)`,
  qualityRange: (field: string) => `تحذير: ${field} خارج المدى المسموح — معالجة النتيجة الفاشلة مؤجلة`,
  employeesRequired: "أضف الموظفين وساعات تشغيلهم (للمركز عمال افتراضيون)",
  employeeHours: (name: string) => `ساعات ${name} يجب أن تكون أكبر من صفر`,
  employeeInactive: (name: string) => `${name} غير نشط في الموارد البشرية`,
  employeeNotAllowed: (name: string, wc: string) => `${name} ليس من الموظفين المسموح لهم في ${wc}`,
  employeeTwice: (name: string) => `${name} مكرر في التأكيد`,
  // corrections
  isCorrection: "تأكيد التصحيح لا يُصحَّح",
  corrected: "التأكيد مُصحَّح مسبقاً",
  orderClosed: "الأمر مغلق: لا تصحيح بعد الإغلاق",
  nextConfirmed: "للعملية التالية تأكيدات: صحّحها أولاً",
  received: (good: number, received: number) => `المستلم ${received} يتجاوز سليم آخر عملية بعد التصحيح (${good}): صحّح الاستلام أولاً`,
} as const;

export const CONF_POST_MSG = { wip: "تكلفة عملية", labor: "تحميل عمالة", machine: "تحميل آلات" } as const;

// ---- helpers ---------------------------------------------------------------

const orderOf = (w: ConfWorld, id: string) => w.orders.find((o) => o.id === id);
export const workOrderOf = (o: ProductionOrder, seq: number) => o.workOrders.find((w) => w.seq === seq);
const centerOf = (ctx: ConfContext, id: string) => ctx.workCenters.find((c) => c.id === id)!;
const employeeName = (ctx: ConfContext, id: string) => ctx.employees.find((e) => e.id === id)?.name ?? id;

/** Live confirmations (not corrections, not corrected). */
export function liveConfirmations(world: Pick<ConfWorld, "confirmations">, orderId: string, seq?: number): OperationConfirmation[] {
  return world.confirmations.filter((c) => c.productionOrderId === orderId && !c.isCorrection && !c.correctedById && (seq === undefined || c.workOrderSeq === seq));
}

/** CF-2: the most (good + scrap) a work order may reach. */
export function confirmLimit(o: ProductionOrder, wo: WorkOrder): number {
  const i = o.workOrders.findIndex((w) => w.seq === wo.seq);
  if (i > 0) return o.workOrders[i - 1].actual.good;
  return round6(o.qty * (1 + (o.rules?.overproductionPct ?? 0) / 100));
}

/** Setup is suggested on the first confirmation on a work center in the order, once. */
export function isFirstOnCenter(world: Pick<ConfWorld, "confirmations">, o: ProductionOrder, workCenterId: string): boolean {
  return !liveConfirmations(world, o.id).some((c) => c.workCenterId === workCenterId);
}

/** Base of the backflush ratio: the planned production quantity (CF-9). */
const productionBase = (o: ProductionOrder) => o.plannedProductionQty || o.qty;

/** CF-6 / CF-7: costs at the given rates. */
export function confirmationCost(d: Pick<ConfirmationDraft, "employees" | "setupH" | "cleanupH" | "machineH">, wc: Pick<WorkCenter, "laborRatePerHour" | "machineRatePerHour" | "defaultWorkers">) {
  const laborH = round6(d.employees.reduce((s, e) => s + (e.hours || 0), 0));
  const fixedH = (d.setupH || 0) + (d.cleanupH || 0);
  const laborAmount = round2(laborH * wc.laborRatePerHour + fixedH * wc.defaultWorkers * wc.laborRatePerHour);
  const machineAmount = round2((d.machineH || 0) * wc.machineRatePerHour + fixedH * wc.machineRatePerHour);
  return { laborH, laborAmount, machineAmount, amount: round2(laborAmount + machineAmount) };
}

/** CF-8: Dr WIP / Cr labor absorption / Cr machine absorption, on the work center's cost center. */
export function confirmationJournal(number: string, date: string, ref: string, cost: { laborAmount: number; machineAmount: number }, wc: WorkCenter, ctx: Pick<ConfContext, "settings">): JournalEntry {
  const lines: JournalLine[] = [{ account: ctx.settings.wipAccount, debit: round2(cost.laborAmount + cost.machineAmount), credit: 0, memo: CONF_POST_MSG.wip }];
  if (cost.laborAmount > 0) lines.push({ account: ctx.settings.laborAbsorptionAccount, debit: 0, credit: cost.laborAmount, memo: CONF_POST_MSG.labor, costCenterId: wc.costCenterId });
  if (cost.machineAmount > 0) lines.push({ account: ctx.settings.machineAbsorptionAccount, debit: 0, credit: cost.machineAmount, memo: CONF_POST_MSG.machine, costCenterId: wc.costCenterId });
  return { number, date, ref, lines };
}

// ---- suggestion ------------------------------------------------------------

/** "تأكيد" prefilled: the rest up to the limit, setup on the first confirmation on the center, cleanup when final. */
export function suggestConfirmation(world: ConfWorld, ctx: ConfContext, orderId: string, seq: number, date: string): ConfirmationDraft {
  const o = orderOf(world, orderId)!;
  const wo = workOrderOf(o, seq)!;
  const wc = centerOf(ctx, wo.workCenterId);
  const done = wo.actual.good + wo.actual.scrap;
  const left = Math.max(0, round6(Math.min(confirmLimit(o, wo), o.qty) - done));
  const share = o.qty > 0 ? left / o.qty : 0;
  const form = wo.qualityFormId ? ctx.qualityForms.find((f) => f.id === wo.qualityFormId) : undefined;
  return {
    orderId,
    workOrderSeq: seq,
    date,
    type: "final",
    goodQty: left,
    scrapQty: 0,
    scrapReason: "",
    setupH: isFirstOnCenter(world, o, wc.id) ? round2(wc.setupMinutes / 60) : 0,
    machineH: round2(wo.plannedMachineH * share),
    cleanupH: round2(wc.cleanupMinutes / 60),
    employees: [],
    qualityResult: form ? Object.fromEntries(form.fields.map((f) => [f.key, null])) : null,
    notes: "",
  };
}

// ---- check -----------------------------------------------------------------

export interface ConfirmationCheck {
  errors: string[];
  warnings: string[];
  backflush: IssueDraft | null;
  backflushCheck: IssueCheck | null;
}

/** CF-1 … CF-5 and the backflush shortage (CF-9), without changing anything. */
export function checkConfirmation(world: ConfWorld, ctx: ConfContext, d: ConfirmationDraft): ConfirmationCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const none = { errors, warnings, backflush: null, backflushCheck: null };
  const o = orderOf(world, d.orderId);
  if (!o || !isOpen(o)) return { ...none, errors: [CONF_MSG.orderNotOpen] };
  const wo = workOrderOf(o, d.workOrderSeq);
  if (!wo) return { ...none, errors: [CONF_MSG.noWorkOrder] };
  if (wo.status === "waiting") return { ...none, errors: [CONF_MSG.waiting] };
  if (wo.status === "done") return { ...none, errors: [CONF_MSG.done] };
  const wc = centerOf(ctx, wo.workCenterId);

  const period = ctx.periods?.find((p) => p.id === d.date.slice(0, 7));
  if (period?.status === "closed") errors.push(CONF_MSG.period(period.name));
  const nums = [d.goodQty, d.scrapQty, d.setupH, d.machineH, d.cleanupH];
  if (nums.some((n) => (n || 0) < 0)) errors.push(CONF_MSG.negative);
  // CF-4
  const hours = d.employees.reduce((s, e) => s + (e.hours || 0), 0);
  if ((d.goodQty || 0) + (d.scrapQty || 0) + (d.setupH || 0) + (d.machineH || 0) + (d.cleanupH || 0) + hours <= EPS) errors.push(CONF_MSG.empty);
  if (d.type === "partial" && (d.cleanupH || 0) > EPS) errors.push(CONF_MSG.cleanupFinal);
  // CF-2
  const limit = confirmLimit(o, wo);
  const total = round6(wo.actual.good + wo.actual.scrap + (d.goodQty || 0) + (d.scrapQty || 0));
  if (total > limit + 1e-6) errors.push(o.workOrders[0].seq === wo.seq ? CONF_MSG.overOrder(limit) : CONF_MSG.overPrevious(limit));
  // CF-3
  const form = wo.qualityFormId ? ctx.qualityForms.find((f) => f.id === wo.qualityFormId) : undefined;
  if (form) {
    for (const f of form.fields) {
      const v = d.qualityResult?.[f.key];
      const blank = v === null || v === undefined || v === "";
      if (d.type === "final" && f.required && blank) errors.push(CONF_MSG.quality(f.label));
      if (!blank && f.type === "number" && ((f.min !== undefined && Number(v) < f.min) || (f.max !== undefined && Number(v) > f.max))) warnings.push(CONF_MSG.qualityRange(f.label));
    }
  }
  // CF-5
  if (wc.defaultWorkers > 0 && !d.employees.length) errors.push(CONF_MSG.employeesRequired);
  const seen = new Set<string>();
  for (const e of d.employees) {
    const name = employeeName(ctx, e.employeeId);
    const emp = ctx.employees.find((x) => x.id === e.employeeId);
    if (!(e.hours > 0)) errors.push(CONF_MSG.employeeHours(name));
    if (!emp || !emp.isActive) errors.push(CONF_MSG.employeeInactive(name));
    if (wc.allowedEmployees.length && !wc.allowedEmployees.some((a) => a.employeeId === e.employeeId)) errors.push(CONF_MSG.employeeNotAllowed(name, wc.name));
    if (seen.has(e.employeeId)) errors.push(CONF_MSG.employeeTwice(name));
    seen.add(e.employeeId);
  }
  // CF-9: backflush of the components linked to this operation, cumulative ratio.
  let backflush: IssueDraft | null = null;
  let backflushCheck: IssueCheck | null = null;
  if ((d.goodQty || 0) + (d.scrapQty || 0) > EPS) {
    const draft = backflushDraft(world, ctx, o, total / productionBase(o), (l) => l.bomOperationSeq === wo.seq, d.date, "");
    if (draft.lines.length) {
      backflush = draft;
      backflushCheck = checkIssue(world, ctx, draft);
      errors.push(...backflushCheck.errors);
    }
  }
  return { errors: [...new Set(errors)], warnings, backflush, backflushCheck };
}

// ---- post ------------------------------------------------------------------

/** Posts an operation confirmation (CF-6 … CF-10). Throws StockError on any rule. */
export function postConfirmation(world: ConfWorld, ctx: ConfContext, d: ConfirmationDraft, meta: StockMeta): PostResult<OperationConfirmation> {
  const check = checkConfirmation(world, ctx, d);
  if (check.errors.length) throw new StockError(check.errors);
  const o = orderOf(world, d.orderId)!;
  const wo = workOrderOf(o, d.workOrderSeq)!;
  const wc = centerOf(ctx, wo.workCenterId);
  const id = meta.newId("cnf");
  const number = meta.nextNumber("confirmation");
  const cost = confirmationCost(d, wc);
  const related: string[] = [];
  const moves: ReservationMove[] = [];
  let backflushIssueId: string | null = null;
  if (check.backflush) {
    const bf = postIssue(world, ctx, { ...check.backflush, triggeredBy: number }, meta);
    backflushIssueId = bf.doc.id;
    related.push(bf.doc.id);
    moves.push(...bf.moves);
  }

  // CF-10: accumulations and states.
  const a = wo.actual;
  wo.actual = {
    good: round6(a.good + (d.goodQty || 0)),
    scrap: round6(a.scrap + (d.scrapQty || 0)),
    runH: round6(a.runH + cost.laborH),
    machineH: round6(a.machineH + (d.machineH || 0)),
    setupH: round6(a.setupH + (d.setupH || 0)),
    cleanupH: round6(a.cleanupH + (d.cleanupH || 0)),
  };
  if (d.type === "final") {
    wo.status = "done";
    const next = o.workOrders[o.workOrders.findIndex((w) => w.seq === wo.seq) + 1];
    if (next && next.status === "waiting") next.status = "ready";
  } else wo.status = "in_progress";
  o.scrapQty = round6(o.workOrders.reduce((s, w) => s + w.actual.scrap, 0));
  if (o.status === "released") o.status = "in_progress";
  o.updatedAt = meta.at;

  const form = wo.qualityFormId ?? null;
  const doc: OperationConfirmation = {
    id,
    number,
    date: d.date,
    postedAt: meta.at,
    postedBy: meta.by,
    productionOrderId: o.id,
    workOrderSeq: wo.seq,
    workCenterId: wc.id,
    type: d.type,
    goodQty: d.goodQty || 0,
    scrapQty: d.scrapQty || 0,
    scrapReason: d.scrapReason ?? "",
    setupH: d.setupH || 0,
    machineH: d.machineH || 0,
    cleanupH: d.cleanupH || 0,
    employees: d.employees.map((e) => ({ ...e })),
    laborH: cost.laborH,
    laborRate: wc.laborRatePerHour,
    machineRate: wc.machineRatePerHour,
    defaultWorkers: wc.defaultWorkers,
    laborAmount: cost.laborAmount,
    machineAmount: cost.machineAmount,
    amount: cost.amount,
    qualityFormId: form,
    qualityResult: form ? { ...(d.qualityResult ?? {}) } : null,
    notes: d.notes ?? "",
    backflushIssueId,
    journal: confirmationJournal(meta.nextNumber("journal"), d.date, o.number, cost, wc, ctx),
    isCorrection: false,
    correctsId: null,
    correctedById: null,
  };
  world.confirmations.push(doc);
  return { doc, warnings: check.warnings, moves, related };
}

/** Exact preview on a copy (posting screens). */
export function previewConfirmation(world: ConfWorld, ctx: ConfContext, d: ConfirmationDraft) {
  const copy = JSON.parse(JSON.stringify({ orders: world.orders, balances: world.balances, batches: world.batches, layers: world.layers, issues: world.issues, receipts: world.receipts, confirmations: world.confirmations })) as ConfWorld;
  let n = 0;
  const meta: StockMeta = { date: d.date, at: `${d.date}T00:00:00.000Z`, by: "", newId: (p) => `${p}-preview-${++n}`, nextNumber: () => "—" };
  try {
    const res = postConfirmation(copy, ctx, d, meta);
    return { doc: res.doc, errors: [] as string[], warnings: res.warnings, backflush: res.doc.backflushIssueId ? copy.issues.find((g) => g.id === res.doc.backflushIssueId) ?? null : null };
  } catch (e) {
    if (e instanceof StockError) return { doc: null, errors: e.errors, warnings: [] as string[], backflush: null };
    throw e;
  }
}

// ---- correction (CF-11) ----------------------------------------------------

export function confirmationCorrectionBlocker(world: ConfWorld, confirmationId: string): string | null {
  const c = world.confirmations.find((x) => x.id === confirmationId)!;
  if (c.isCorrection) return CONF_MSG.isCorrection;
  if (c.correctedById) return CONF_MSG.corrected;
  const o = orderOf(world, c.productionOrderId)!;
  if (o.status === "closed") return CONF_MSG.orderClosed;
  const i = o.workOrders.findIndex((w) => w.seq === c.workOrderSeq);
  const next = o.workOrders[i + 1];
  if (next && liveConfirmations(world, o.id, next.seq).length) return CONF_MSG.nextConfirmed;
  const wo = o.workOrders[i];
  if (!next && o.receivedQty > wo.actual.good - c.goodQty + 1e-6) return CONF_MSG.received(round6(wo.actual.good - c.goodQty), o.receivedQty);
  if (c.backflushIssueId) {
    const bf = world.issues.find((g) => g.id === c.backflushIssueId);
    if (bf && !bf.correctedById) {
      const err = issueCorrectionBlocker(world, bf.id);
      // The backflush issue itself answers "use the triggering document"; only other reasons block.
      if (err && !err.includes(c.number)) return err;
    }
  }
  return null;
}

/** Reverses the journal, the accumulations, the backflush issue and the work order states. */
export function correctConfirmation(world: ConfWorld, ctx: ConfContext, confirmationId: string, meta: StockMeta): PostResult<OperationConfirmation> {
  const block = confirmationCorrectionBlocker(world, confirmationId);
  if (block) throw new StockError([block]);
  const c = world.confirmations.find((x) => x.id === confirmationId)!;
  const o = orderOf(world, c.productionOrderId)!;
  const i = o.workOrders.findIndex((w) => w.seq === c.workOrderSeq);
  const wo = o.workOrders[i];
  const id = meta.newId("cnf");
  const number = meta.nextNumber("confirmation");
  const related: string[] = [];
  const moves: ReservationMove[] = [];
  if (c.backflushIssueId) {
    const bf = world.issues.find((g) => g.id === c.backflushIssueId);
    if (bf && !bf.correctedById) {
      const r = correctIssue(world, ctx, bf.id, meta, true);
      related.push(r.doc.id);
      moves.push(...r.moves);
    }
  }
  const a = wo.actual;
  wo.actual = {
    good: Math.max(0, round6(a.good - c.goodQty)),
    scrap: Math.max(0, round6(a.scrap - c.scrapQty)),
    runH: Math.max(0, round6(a.runH - c.laborH)),
    machineH: Math.max(0, round6(a.machineH - c.machineH)),
    setupH: Math.max(0, round6(a.setupH - c.setupH)),
    cleanupH: Math.max(0, round6(a.cleanupH - c.cleanupH)),
  };
  c.correctedById = id;
  const rest = liveConfirmations(world, o.id, wo.seq);
  wo.status = rest.some((x) => x.type === "final") ? "done" : rest.length ? "in_progress" : "ready";
  const next = o.workOrders[i + 1];
  if (next && wo.status !== "done" && next.status === "ready") next.status = "waiting";
  o.scrapQty = round6(o.workOrders.reduce((s, w) => s + w.actual.scrap, 0));
  if (o.status === "in_progress" && !hasMovements(o)) o.status = "released";
  o.updatedAt = meta.at;

  const doc: OperationConfirmation = {
    ...JSON.parse(JSON.stringify(c)),
    id,
    number,
    date: meta.date,
    postedAt: meta.at,
    postedBy: meta.by,
    backflushIssueId: related[0] ?? null,
    journal: reverseJournal(c.journal, meta.nextNumber("journal"), meta.date),
    isCorrection: true,
    correctsId: c.id,
    correctedById: null,
    notes: "",
  };
  world.confirmations.push(doc);
  return { doc, warnings: [], moves, related };
}

/** Confirmations of an order, oldest first (order documents tab). */
export const orderConfirmations = (world: Pick<ConfWorld, "confirmations">, orderId: string) => world.confirmations.filter((c) => c.productionOrderId === orderId);

// ---- complete the order in one step (FC-1) ----------------------------------

export interface CompleteOptions {
  date: string;
  /** Quality records of the work orders that have a form, by work order seq */
  quality: Record<number, QualityValues>;
  batch: { code: string; expiryDate: string | null } | null;
}

export interface CompleteResult {
  docs: { kind: "goodsIssue" | "confirmation" | "goodsReceipt"; id: string; number: string; amount: number }[];
  warnings: string[];
  moves: ReservationMove[];
}

/** Crew of a work order: the center's allowed employees, else active production staff, `workers` of them. */
export function defaultCrew(ctx: Pick<ConfContext, "employees">, wc: WorkCenter, workers: number): string[] {
  const pool = wc.allowedEmployees.length ? wc.allowedEmployees.map((a) => a.employeeId) : ctx.employees.filter((e) => e.isActive && e.department === "الإنتاج").map((e) => e.id);
  return pool.filter((id) => ctx.employees.find((e) => e.id === id)?.isActive).slice(0, Math.max(1, workers));
}

/** Work orders that still need a final confirmation. */
export const openWorkOrders = (o: ProductionOrder) => o.workOrders.filter((w) => w.status !== "done");

/**
 * FC-1: the manual issue of what is left, a final confirmation of every open work order at the planned
 * time for the rest of the quantity, then the receipt — separate documents, the same rules. Any broken rule
 * throws before the caller's state is kept (callers run it on a draft or a copy).
 */
export function completeOrder(world: ConfWorld, ctx: ConfContext, orderId: string, opts: CompleteOptions, meta: StockMeta): CompleteResult {
  const o = orderOf(world, orderId);
  if (!o || !isOpen(o)) throw new StockError([CONF_MSG.orderNotOpen]);
  const out: CompleteResult = { docs: [], warnings: [], moves: [] };
  const keep = (kind: CompleteResult["docs"][number]["kind"], r: PostResult<{ id: string; number: string; amount: number }>) => {
    out.docs.push({ kind, id: r.doc.id, number: r.doc.number, amount: r.doc.amount });
    out.warnings.push(...r.warnings);
    out.moves.push(...r.moves);
    for (const id of r.related) {
      const g = world.issues.find((x) => x.id === id);
      if (g) out.docs.push({ kind: "goodsIssue", id, number: g.number, amount: g.amount });
    }
  };
  const issueLines = suggestIssue(world, ctx, orderId).lines.filter((l) => l.qty > 0);
  if (issueLines.length) keep("goodsIssue", postIssue(world, ctx, { orderId, date: opts.date, lines: issueLines }, meta));
  for (const wo of openWorkOrders(o)) {
    const wc = centerOf(ctx, wo.workCenterId);
    const s = suggestConfirmation(world, ctx, o.id, wo.seq, opts.date);
    const share = o.qty > 0 ? s.goodQty / o.qty : 0;
    const runH = round2(wo.plannedRunH * share) || 0.25;
    const crew = wc.defaultWorkers > 0 ? defaultCrew(ctx, wc, wo.workers || wc.defaultWorkers) : [];
    const d: ConfirmationDraft = { ...s, type: "final", employees: crew.map((employeeId) => ({ employeeId, hours: runH })), qualityResult: wo.qualityFormId ? opts.quality[wo.seq] ?? s.qualityResult : null };
    keep("confirmation", postConfirmation(world, ctx, d, meta));
  }
  const r = suggestReceipt(world, ctx, orderId, opts.date);
  const batch = r.batch && opts.batch ? { ...r.batch, code: opts.batch.code || r.batch.code, expiryDate: opts.batch.expiryDate } : r.batch;
  const byProducts = r.byProducts.map((bp) => ({ ...bp, batch: bp.batch && batch ? { ...bp.batch, code: batch.code, expiryDate: batch.expiryDate } : bp.batch }));
  keep("goodsReceipt", postReceipt(world, ctx, { ...r, batch, byProducts, isLastReceipt: true }, meta));
  return out;
}

/** FC-1 preview on a copy: the documents it would post, or the rules it breaks. */
export function previewComplete(world: ConfWorld, ctx: ConfContext, orderId: string, opts: CompleteOptions) {
  const copy = JSON.parse(JSON.stringify({ orders: world.orders, balances: world.balances, batches: world.batches, layers: world.layers, issues: world.issues, receipts: world.receipts, confirmations: world.confirmations })) as ConfWorld;
  let n = 0;
  const meta: StockMeta = { date: opts.date, at: `${opts.date}T00:00:00.000Z`, by: "", newId: (p) => `${p}-preview-${++n}`, nextNumber: () => "—" };
  try {
    return { result: completeOrder(copy, ctx, orderId, opts, meta), errors: [] as string[] };
  } catch (e) {
    if (e instanceof StockError) return { result: null, errors: e.errors };
    throw e;
  }
}
