/**
 * Overhead rates (spec-overhead-settings §4: OH-1…OH-8) — validation, rule selection and calculation.
 * Pure functions, no React.
 */
import type { OverheadBasis, OverheadRate, OverheadScope, WorkCenter } from "@/lib/types/manufacturing";
import type { Item, ReferenceData } from "@/lib/types/reference";
import { codeError, MD_MSG, nameError } from "./master-data";

export type OverheadRateDraft = Omit<OverheadRate, "id" | "createdAt" | "createdBy" | "updatedAt"> & { id?: string };
export type OverheadErrors = Partial<Record<keyof OverheadRateDraft, string>>;

export const OH_MSG = {
  ...MD_MSG,
  ratePositive: "المعدل يجب أن يكون أكبر من صفر",
  duplicateActive: "توجد قاعدة نشطة أخرى لنفس الأساس والنطاق",
  scopeRefRequired: "اختر مرجع النطاق",
  scopeRefInvalid: "المرجع غير موجود أو غير نشط أو من منظمة أخرى",
  accountInvalid: "الحساب غير موجود أو غير نشط في دليل الحسابات",
  costCenterInvalid: "مركز التكلفة غير موجود أو غير نشط",
  orgLocked: "لا يمكن تغيير المنظمة",
  inUse: "طُبِّقت القاعدة على مستندات؛ يمكنك إلغاء تنشيطها",
} as const;

export const COST_BASES: OverheadBasis[] = ["material_cost", "labor_cost", "machine_cost"];
/** Bases computed per work order (OH-6). */
export const WORK_ORDER_BASES: OverheadBasis[] = ["labor_cost", "machine_cost", "labor_hours", "machine_hours"];
export const HEADER_BASES: OverheadBasis[] = ["material_cost", "produced_qty", "per_document"];
export const BASES: OverheadBasis[] = ["machine_hours", "labor_hours", "labor_cost", "machine_cost", "material_cost", "produced_qty", "per_document"];
/** OH-5: most specific first. */
export const SCOPE_PRIORITY: OverheadScope[] = ["product", "item_category", "work_center", "all"];

export const isPercentBasis = (b: OverheadBasis) => COST_BASES.includes(b);

export function validateOverheadRate(
  d: OverheadRateDraft,
  ctx: { others: OverheadRate[]; reference: ReferenceData; workCenters: WorkCenter[]; original?: OverheadRate; usageCount?: number },
): OverheadErrors {
  const e: OverheadErrors = {};
  // OH-1
  const ce = codeError(d.code, d.id, d.organizationId, ctx.others);
  if (ce) e.code = ce;
  const ne = nameError(d.name, d.id, d.organizationId, ctx.others);
  if (ne) e.name = ne;
  if (d.rate === null || d.rate === undefined || Number.isNaN(d.rate)) e.rate = OH_MSG.required;
  else if (d.rate <= 0) e.rate = OH_MSG.ratePositive;
  // OH-4
  if (ctx.original && ctx.original.organizationId !== d.organizationId) e.organizationId = OH_MSG.orgLocked;

  // OH-3
  if (d.scope !== "all") {
    if (!d.scopeRefId) e.scopeRefId = OH_MSG.scopeRefRequired;
    else {
      const kept = ctx.original?.scopeRefId === d.scopeRefId;
      const ok =
        d.scope === "work_center"
          ? ctx.workCenters.some((w) => w.id === d.scopeRefId && w.organizationId === d.organizationId && (w.isActive || kept))
          : d.scope === "product"
            ? ctx.reference.items.some((i) => i.id === d.scopeRefId && i.organizationId === d.organizationId && (i.isActive || kept))
            : ctx.reference.itemGroups.some((g) => g.id === d.scopeRefId);
      if (!ok) e.scopeRefId = OH_MSG.scopeRefInvalid;
    }
  }
  if (!d.absorptionAccount) e.absorptionAccount = OH_MSG.required;
  else {
    const a = ctx.reference.accounts.find((x) => x.number === d.absorptionAccount);
    if (!a || (!a.isActive && ctx.original?.absorptionAccount !== d.absorptionAccount)) e.absorptionAccount = OH_MSG.accountInvalid;
  }
  if (d.costCenterId) {
    const cc = ctx.reference.costCenters.find((c) => c.id === d.costCenterId);
    if (!cc || (!cc.isActive && ctx.original?.costCenterId !== d.costCenterId)) e.costCenterId = OH_MSG.costCenterInvalid;
  }

  // OH-2
  if (d.isActive) {
    const clash = ctx.others.some(
      (r) => r.id !== d.id && r.isActive && r.organizationId === d.organizationId && r.basis === d.basis && r.scope === d.scope && (r.scopeRefId ?? null) === (d.scope === "all" ? null : (d.scopeRefId ?? null)),
    );
    if (clash) e.basis = OH_MSG.duplicateActive;
  }
  return e;
}

/** OH-4 */
export function canDeleteOverheadRate(usageCount: number): { ok: true } | { ok: false; reason: string } {
  return usageCount === 0 ? { ok: true } : { ok: false, reason: OH_MSG.inUse };
}

export function emptyOverheadRate(organizationId: string): OverheadRateDraft {
  return { code: "", name: "", organizationId, description: "", isActive: true, basis: "machine_hours", rate: 0, scope: "all", scopeRefId: null, absorptionAccount: "", costCenterId: null };
}

export interface RuleContext {
  product: Pick<Item, "id" | "itemGroupId"> | undefined;
  workCenterId?: string | null;
}

/** Does a rule's scope match the product / work center? */
function matches(r: OverheadRate, c: RuleContext): boolean {
  switch (r.scope) {
    case "all":
      return true;
    case "product":
      return !!c.product && r.scopeRefId === c.product.id;
    case "item_category":
      return !!c.product && r.scopeRefId === c.product.itemGroupId;
    case "work_center":
      return !!c.workCenterId && r.scopeRefId === c.workCenterId;
  }
}

/**
 * OH-5: the most specific active rule for one basis (product → item category → work center → all).
 * Returns the chosen rule and the more general candidates it overrides.
 */
export function selectRule(rates: OverheadRate[], basis: OverheadBasis, c: RuleContext, organizationId?: string): { rule: OverheadRate | null; skipped: OverheadRate[] } {
  const candidates = rates
    .filter((r) => r.isActive && r.basis === basis && (!organizationId || r.organizationId === organizationId) && matches(r, c))
    .sort((a, b) => SCOPE_PRIORITY.indexOf(a.scope) - SCOPE_PRIORITY.indexOf(b.scope));
  return { rule: candidates[0] ?? null, skipped: candidates.slice(1) };
}

/** Quantities overhead is applied to, per work order (OH-6) and for the whole document. */
export interface OverheadWorkOrderBase {
  seq: number;
  workCenterId: string;
  laborCost: number;
  machineCost: number;
  /** Person-hours (hours × workers), setup and cleanup included */
  laborHours: number;
  machineHours: number;
}

export interface OverheadInput {
  organizationId: string;
  product: Pick<Item, "id" | "itemGroupId"> | undefined;
  workOrders: OverheadWorkOrderBase[];
  materialCost: number;
  producedQty: number;
}

/** OH-8: one fixed line per applied rule. */
export interface OverheadLine {
  rateId: string;
  code: string;
  name: string;
  basis: OverheadBasis;
  rate: number;
  scope: OverheadScope;
  scopeRefId: string | null;
  absorptionAccount: string;
  costCenterId: string | null;
  /** Sum of the basis over the work orders / document */
  baseAmount: number;
  amount: number;
  /** Work orders the rule was applied to (hour/resource bases) */
  workOrderSeqs: number[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

const woBase = (wo: OverheadWorkOrderBase, b: OverheadBasis) =>
  b === "labor_cost" ? wo.laborCost : b === "machine_cost" ? wo.machineCost : b === "labor_hours" ? wo.laborHours : wo.machineHours;

/** OH-5…OH-8: overhead lines for a document with the rates current now (planned at release, actual at closing). */
export function computeOverhead(rates: OverheadRate[], input: OverheadInput): OverheadLine[] {
  const lines = new Map<string, OverheadLine>();
  const add = (rule: OverheadRate, base: number, seq?: number) => {
    if (!base) return;
    const l =
      lines.get(rule.id) ??
      ({
        rateId: rule.id,
        code: rule.code,
        name: rule.name,
        basis: rule.basis,
        rate: rule.rate,
        scope: rule.scope,
        scopeRefId: rule.scopeRefId,
        absorptionAccount: rule.absorptionAccount,
        costCenterId: rule.costCenterId,
        baseAmount: 0,
        amount: 0,
        workOrderSeqs: [],
      } satisfies OverheadLine);
    l.baseAmount = r6(l.baseAmount + base);
    if (seq !== undefined) l.workOrderSeqs.push(seq);
    lines.set(rule.id, l);
  };

  for (const b of WORK_ORDER_BASES)
    for (const wo of input.workOrders) {
      const { rule } = selectRule(rates, b, { product: input.product, workCenterId: wo.workCenterId }, input.organizationId);
      if (rule) add(rule, woBase(wo, b), wo.seq);
    }
  for (const b of HEADER_BASES) {
    const { rule } = selectRule(rates, b, { product: input.product }, input.organizationId);
    if (!rule) continue;
    add(rule, b === "material_cost" ? input.materialCost : b === "produced_qty" ? input.producedQty : 1);
  }

  return [...lines.values()].map((l) => ({ ...l, baseAmount: r6(l.baseAmount), amount: r2(isPercentBasis(l.basis) ? (l.baseAmount * l.rate) / 100 : l.baseAmount * l.rate) }));
}
