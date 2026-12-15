/**
 * BOM rules (spec-boms §4: BOM-1…BOM-14) and draft helpers. Pure functions, no React.
 */
import type { Bom, BomByProduct, BomComponent, BomOperation, Operation, WorkCenter } from "@/lib/types/manufacturing";
import type { Item, ReferenceData } from "@/lib/types/reference";
import { defaultActiveBom, findCycle, uomFactor } from "./explode";
import { CODE_RE, MD_MSG } from "./master-data";

export type BomDraft = Omit<Bom, "id" | "createdAt" | "createdBy" | "updatedAt"> & { id?: string };

type FieldErrors<T> = Partial<Record<keyof T, string>>;

export interface BomErrors {
  header: FieldErrors<BomDraft>;
  components: Record<string, FieldErrors<BomComponent>>;
  /** key: `${componentId}:${index}` */
  substitutes: Record<string, Partial<Record<"itemId" | "equivalentQty" | "uomId" | "priority", string>>>;
  operations: Record<string, FieldErrors<BomOperation>>;
  byProducts: Record<string, FieldErrors<BomByProduct>>;
  /** Errors not tied to one field (cycle, share total …) */
  general: string[];
}

export const BOM_MSG = {
  ...MD_MSG,
  codeTakenOtherProduct: "الكود مستخدم لقائمة مواد منتج آخر",
  versionTaken: "رقم الإصدار مستخدم لهذا الكود",
  qtyPositive: "الكمية يجب أن تكون أكبر من صفر",
  pctRange: "النسبة بين 0 و 100",
  productInvalid: "المنتج غير موجود أو غير نشط أو من منظمة أخرى",
  productKind: "منتج قائمة التصنيع يجب أن يكون منتجاً نهائياً أو نصف مصنّع",
  uomNotOfItem: "الوحدة ليست من وحدات الصنف",
  itemInvalid: "الصنف غير موجود أو غير نشط أو من منظمة أخرى",
  serviceItem: "المكوّن يجب أن يكون صنفاً مخزنياً غير خدمي",
  selfComponent: "لا يمكن أن يكون المنتج مكوّناً لنفسه",
  cycle: (path: string) => `حلقة في قائمة المواد: ${path}`,
  duplicateForOperation: "الصنف مكرر لنفس العملية",
  operationMissing: "العملية غير موجودة في مسار هذه القائمة",
  workCenterRequired: "مركز العمل إلزامي لكل عملية",
  workCenterInvalid: "مركز العمل غير موجود أو غير نشط أو من منظمة أخرى",
  templateInvalid: "قالب العملية غير موجود أو غير نشط",
  warehouseInvalid: "المستودع غير موجود أو غير نشط",
  seqDuplicate: "التسلسل مكرر",
  seqPositive: "التسلسل يجب أن يكون عدداً صحيحاً أكبر من صفر",
  byProductShare: "مجموع حصص تكلفة المنتجات الثانوية يتجاوز 100%",
  byProductIsProduct: "المنتج الثانوي لا يكون منتج القائمة",
  phantomOps: "الـ Phantom لا يحمل عمليات",
  phantomByProducts: "الـ Phantom لا يحمل منتجات ثانوية",
  phantomScrap: "الـ Phantom بلا هالك منتج",
  toleranceStrictOnly: "نسبة السماح للسياسة المقيّدة فقط",
  subSameAsOriginal: "البديل لا يكون الصنف الأصلي",
  subIsProduct: "البديل لا يكون منتج القائمة",
  subDuplicate: "البديل مكرر تحت نفس المكوّن",
  subPriorityDuplicate: "الأولوية مكررة تحت نفس المكوّن",
  subPhantom: "البديل لا يكون Phantom",
  noComponents: "لا يمكن تفعيل قائمة مواد بلا مكوّنات",
  notDraft: "التعديل والحذف للمسودة فقط",
  orgLocked: "لا يمكن تغيير المنظمة",
  inUse: "قائمة المواد مستخدمة؛ يمكنك أرشفتها",
} as const;

export interface BomRuleContext {
  boms: Bom[];
  reference: ReferenceData;
  workCenters: WorkCenter[];
  operations: Operation[];
  original?: Bom;
}

const pctError = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? MD_MSG.required : v < 0 || v > 100 ? BOM_MSG.pctRange : undefined);
const posError = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? MD_MSG.required : v <= 0 ? BOM_MSG.qtyPositive : undefined);

/** Item usable on a BOM line: exists, active (or unchanged on the original), same organization, not a service (BOM-5, BOM-14). */
function itemError(itemId: string, orgId: string, items: Map<string, Item>, keptIds: Set<string>): string | undefined {
  if (!itemId) return MD_MSG.required;
  const i = items.get(itemId);
  if (!i || i.organizationId !== orgId || (!i.isActive && !keptIds.has(itemId))) return BOM_MSG.itemInvalid;
  if (i.isService) return BOM_MSG.serviceItem;
}

const uomError = (item: Item | undefined, uomId: string) => (!uomId ? MD_MSG.required : item && uomFactor(item, uomId) === undefined ? BOM_MSG.uomNotOfItem : undefined);

export function validateBom(d: BomDraft, ctx: BomRuleContext): BomErrors {
  const e: BomErrors = { header: {}, components: {}, substitutes: {}, operations: {}, byProducts: {}, general: [] };
  const items = new Map(ctx.reference.items.map((i) => [i.id, i]));
  const orig = ctx.original;
  // References already on the saved BOM stay valid even if they were deactivated since.
  const keptItems = new Set(orig ? [orig.productItemId, ...orig.components.flatMap((c) => [c.itemId, ...c.substitutes.map((s) => s.itemId)]), ...orig.byProducts.map((b) => b.itemId)] : []);
  const keptCenters = new Set(orig?.operations.map((o) => o.workCenterId) ?? []);
  const keptWarehouses = new Set(orig ? [orig.receiptWarehouseId, ...orig.components.map((c) => c.issueWarehouseId)].filter(Boolean) as string[] : []);
  const whError = (id: string | null) => {
    if (!id) return;
    const w = ctx.reference.warehouses.find((x) => x.id === id);
    if (!w || (!w.isActive && !keptWarehouses.has(id))) return BOM_MSG.warehouseInvalid;
  };
  const H = e.header;

  // Header
  const code = d.code.trim();
  if (!code) H.code = MD_MSG.required;
  else if (code.length > 50) H.code = MD_MSG.codeLength;
  else if (!CODE_RE.test(code)) H.code = MD_MSG.codeFormat;
  else {
    const same = ctx.boms.filter((b) => b.id !== d.id && b.organizationId === d.organizationId && b.code.trim().toLowerCase() === code.toLowerCase());
    if (same.some((b) => b.productItemId !== d.productItemId)) H.code = BOM_MSG.codeTakenOtherProduct;
    else if (same.some((b) => b.version === d.version)) H.code = BOM_MSG.versionTaken;
  }
  if (!d.name.trim()) H.name = MD_MSG.required;
  else if (d.name.trim().length > 200) H.name = MD_MSG.nameLength;
  if (orig && orig.organizationId !== d.organizationId) H.organizationId = BOM_MSG.orgLocked; // BOM-10

  const product = items.get(d.productItemId);
  if (!d.productItemId) H.productItemId = MD_MSG.required;
  else if (!product || product.organizationId !== d.organizationId || product.isService || (!product.isActive && !keptItems.has(d.productItemId))) H.productItemId = BOM_MSG.productInvalid;
  else if (d.type === "manufacture" && product.category !== "finished" && product.category !== "semi") H.productItemId = BOM_MSG.productKind;
  const pu = uomError(product, d.uomId);
  if (pu) H.uomId = pu;
  const bq = posError(d.baseQty);
  if (bq) H.baseQty = bq;
  for (const k of ["issueTolerancePct", "overproductionPct", "productScrapPct"] as const) {
    const pe = pctError(d[k]);
    if (pe) H[k] = pe;
  }
  // BOM-11
  if (!H.issueTolerancePct && d.consumptionPolicy === "flexible" && d.issueTolerancePct > 0) H.issueTolerancePct = BOM_MSG.toleranceStrictOnly;
  const rw = whError(d.receiptWarehouseId);
  if (rw) H.receiptWarehouseId = rw;

  // BOM-8
  if (d.type === "phantom") {
    if (d.operations.length) e.general.push(BOM_MSG.phantomOps);
    if (d.byProducts.length) e.general.push(BOM_MSG.phantomByProducts);
    if (d.productScrapPct > 0) H.productScrapPct = BOM_MSG.phantomScrap;
  }

  // Operations (BOM-12)
  const opSeqs = new Map<number, number>();
  for (const o of d.operations) opSeqs.set(o.seq, (opSeqs.get(o.seq) ?? 0) + 1);
  for (const o of d.operations) {
    const oe: FieldErrors<BomOperation> = {};
    if (!Number.isInteger(o.seq) || o.seq <= 0) oe.seq = BOM_MSG.seqPositive;
    else if ((opSeqs.get(o.seq) ?? 0) > 1) oe.seq = BOM_MSG.seqDuplicate;
    if (!o.name.trim()) oe.name = MD_MSG.required;
    if (!o.workCenterId) oe.workCenterId = BOM_MSG.workCenterRequired;
    else {
      const wc = ctx.workCenters.find((w) => w.id === o.workCenterId);
      if (!wc || wc.organizationId !== d.organizationId || (!wc.isActive && !keptCenters.has(o.workCenterId))) oe.workCenterId = BOM_MSG.workCenterInvalid;
    }
    if (o.operationId && !ctx.operations.some((t) => t.id === o.operationId)) oe.operationId = BOM_MSG.templateInvalid;
    for (const k of ["runMinutes", "waitMinutes"] as const) if (o[k] === null || Number.isNaN(o[k]) || o[k] < 0) oe[k] = MD_MSG.min0;
    if (o.workers !== null && (o.workers < 0 || !Number.isInteger(o.workers))) oe.workers = MD_MSG.integer;
    if (o.usesMachine && (o.machineMinutes === null || Number.isNaN(o.machineMinutes) || o.machineMinutes < 0)) oe.machineMinutes = MD_MSG.min0;
    if (Object.keys(oe).length) e.operations[o.id] = oe;
  }
  const validSeq = (seq: number | null) => seq === null || d.operations.some((o) => o.seq === seq);

  // Components (BOM-5, BOM-6, BOM-13, BOM-14)
  const perOp = new Map<string, number>();
  for (const c of d.components) {
    const key = `${c.itemId}@${c.bomOperationSeq ?? "-"}`;
    perOp.set(key, (perOp.get(key) ?? 0) + 1);
  }
  for (const c of d.components) {
    const ce: FieldErrors<BomComponent> = {};
    const ie = itemError(c.itemId, d.organizationId, items, keptItems);
    if (ie) ce.itemId = ie;
    else if (c.itemId === d.productItemId) ce.itemId = BOM_MSG.selfComponent;
    else if ((perOp.get(`${c.itemId}@${c.bomOperationSeq ?? "-"}`) ?? 0) > 1) ce.itemId = BOM_MSG.duplicateForOperation;
    const ue = uomError(items.get(c.itemId), c.uomId);
    if (ue) ce.uomId = ue;
    const qe = posError(c.qty);
    if (qe) ce.qty = qe;
    const se = pctError(c.scrapPct);
    if (se) ce.scrapPct = se;
    if (!validSeq(c.bomOperationSeq)) ce.bomOperationSeq = BOM_MSG.operationMissing;
    const we = whError(c.issueWarehouseId);
    if (we) ce.issueWarehouseId = we;
    if (Object.keys(ce).length) e.components[c.id] = ce;

    const subItems = new Map<string, number>();
    const prios = new Map<number, number>();
    for (const s of c.substitutes) {
      subItems.set(s.itemId, (subItems.get(s.itemId) ?? 0) + 1);
      prios.set(s.priority, (prios.get(s.priority) ?? 0) + 1);
    }
    c.substitutes.forEach((s, i) => {
      const sub: BomErrors["substitutes"][string] = {};
      const sie = itemError(s.itemId, d.organizationId, items, keptItems);
      if (sie) sub.itemId = sie;
      else if (s.itemId === c.itemId) sub.itemId = BOM_MSG.subSameAsOriginal;
      else if (s.itemId === d.productItemId) sub.itemId = BOM_MSG.subIsProduct;
      else if ((subItems.get(s.itemId) ?? 0) > 1) sub.itemId = BOM_MSG.subDuplicate;
      else if (defaultActiveBom(ctx.boms, s.itemId)?.type === "phantom") sub.itemId = BOM_MSG.subPhantom;
      const sue = uomError(items.get(s.itemId), s.uomId);
      if (sue) sub.uomId = sue;
      const sq = posError(s.equivalentQty);
      if (sq) sub.equivalentQty = sq;
      if (!Number.isInteger(s.priority) || s.priority <= 0) sub.priority = BOM_MSG.seqPositive;
      else if ((prios.get(s.priority) ?? 0) > 1) sub.priority = BOM_MSG.subPriorityDuplicate;
      if (Object.keys(sub).length) e.substitutes[`${c.id}:${i}`] = sub;
    });
  }

  // By-products (BOM-4, BOM-6)
  for (const b of d.byProducts) {
    const be: FieldErrors<BomByProduct> = {};
    const ie = itemError(b.itemId, d.organizationId, items, keptItems);
    if (ie) be.itemId = ie;
    else if (b.itemId === d.productItemId) be.itemId = BOM_MSG.byProductIsProduct;
    const ue = uomError(items.get(b.itemId), b.uomId);
    if (ue) be.uomId = ue;
    const qe = posError(b.qty);
    if (qe) be.qty = qe;
    const pe = pctError(b.costSharePct);
    if (pe) be.costSharePct = pe;
    if (!validSeq(b.bomOperationSeq)) be.bomOperationSeq = BOM_MSG.operationMissing;
    if (Object.keys(be).length) e.byProducts[b.id] = be;
  }
  if (d.byProducts.reduce((a, b) => a + (b.costSharePct || 0), 0) > 100) e.general.push(BOM_MSG.byProductShare);

  // BOM-1 (self-component is reported on the line above)
  if (d.productItemId && !d.components.some((c) => c.itemId === d.productItemId)) {
    const path = findCycle({ id: d.id ?? "__draft__", productItemId: d.productItemId, components: d.components }, ctx.boms);
    if (path) {
      const names = path.map((id) => items.get(id)?.name ?? id).join(" ← ");
      e.general.push(BOM_MSG.cycle(names));
      const first = d.components.find((c) => c.itemId === path[1] || c.substitutes.some((s) => s.itemId === path[1]));
      if (first) e.components[first.id] = { ...e.components[first.id], itemId: BOM_MSG.cycle(names) };
    }
  }
  return e;
}

export function hasErrors(e: BomErrors): boolean {
  return (
    e.general.length > 0 ||
    Object.keys(e.header).length > 0 ||
    [e.components, e.substitutes, e.operations, e.byProducts].some((m) => Object.keys(m).length > 0)
  );
}

/** Flat list of every message (for activation checks and toasts). */
export function errorList(e: BomErrors): string[] {
  const out = [...e.general, ...Object.values(e.header)];
  for (const m of [e.components, e.substitutes, e.operations, e.byProducts]) for (const f of Object.values(m)) out.push(...(Object.values(f) as string[]));
  return [...new Set(out.filter(Boolean))];
}

/** BOM-7 + full validation: why a draft cannot be activated (empty = ok). */
export function activationBlockers(bom: Bom, ctx: BomRuleContext): string[] {
  if (bom.status !== "draft") return [BOM_MSG.notDraft];
  const out: string[] = [];
  if (!bom.components.length) out.push(BOM_MSG.noComponents);
  out.push(...errorList(validateBom(bom, { ...ctx, original: bom })));
  return out;
}

/** BOM-10: only unused drafts can be deleted. */
export function canDeleteBom(bom: Bom, usageCount: number): { ok: true } | { ok: false; reason: string } {
  if (bom.status !== "draft") return { ok: false, reason: BOM_MSG.notDraft };
  if (usageCount > 0) return { ok: false, reason: BOM_MSG.inUse };
  return { ok: true };
}

/** Next version number for a product (1, 2, …). */
export function nextVersion(boms: Bom[], productItemId: string): number {
  return Math.max(0, ...boms.filter((b) => b.productItemId === productItemId).map((b) => b.version)) + 1;
}

export function emptyBom(organizationId: string): BomDraft {
  return {
    code: "",
    name: "",
    organizationId,
    productItemId: "",
    baseQty: 100,
    uomId: "",
    type: "manufacture",
    version: 1,
    status: "draft",
    isDefault: false,
    consumptionPolicy: "strict",
    issueTolerancePct: 0,
    overproductionPct: 0,
    readiness: "all_materials",
    productScrapPct: 0,
    receiptWarehouseId: null,
    notes: "",
    attachments: [],
    components: [],
    operations: [],
    byProducts: [],
    sourceBomId: null,
    activatedBy: null,
    activatedAt: null,
  };
}

/** BOM-12: an operation added from a template copies its values and proposes the previous operation's center. */
export function operationFromTemplate(t: Operation, existing: BomOperation[], newId: string): BomOperation {
  const sorted = [...existing].sort((a, b) => a.seq - b.seq);
  const last = sorted[sorted.length - 1];
  return {
    id: newId,
    seq: last ? Math.floor(last.seq / 10) * 10 + 10 : 10,
    operationId: t.id,
    name: t.name,
    workCenterId: t.defaultWorkCenterId ?? last?.workCenterId ?? "",
    runMinutes: t.runMinutes,
    workers: t.workers,
    waitMinutes: t.waitMinutes,
    usesMachine: t.usesMachine,
    machineMinutes: t.machineMinutes,
    instructions: t.instructions,
    qualityFormId: t.qualityFormId,
  };
}

/** Deep copy with fresh line ids (new version, copy). */
export function cloneLines(b: Pick<Bom, "components" | "operations" | "byProducts">, id: (p: string) => string) {
  return {
    components: b.components.map((c) => ({ ...c, id: id("bc"), substitutes: c.substitutes.map((s) => ({ ...s })) })),
    operations: b.operations.map((o) => ({ ...o, id: id("bop") })),
    byProducts: b.byProducts.map((x) => ({ ...x, id: id("bbp") })),
  };
}
