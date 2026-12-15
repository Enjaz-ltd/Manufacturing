/**
 * Work center rules (spec-work-centers §4). Pure functions, no React.
 */
import type { WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";

export type WorkCenterDraft = Omit<WorkCenter, "id" | "createdAt" | "createdBy" | "updatedAt"> & { id?: string };
export type WorkCenterErrors = Partial<Record<keyof WorkCenterDraft, string>> & {
  equipmentRows?: Record<number, string>;
  employeeRows?: Record<number, string>;
};

export const WC_MSG = {
  required: "هذا الحقل إلزامي",
  codeTaken: "الكود مستخدم مسبقاً",
  nameTaken: "الاسم مستخدم مسبقاً",
  codeFormat: "الكود يقبل الحروف والأرقام و - _ فقط",
  codeLength: "الحد الأقصى 50 حرفاً",
  nameLength: "الحد الأقصى 200 حرف",
  costCenterInvalid: "مركز التكلفة غير موجود أو غير نشط أو من منظمة أخرى",
  zoneInvalid: "الموقع غير موجود أو غير نشط أو من منظمة أخرى",
  min0: "القيمة يجب أن تكون صفراً أو أكثر",
  integer: "عدد العمال يجب أن يكون عدداً صحيحاً",
  assetInvalid: "الأصل غير موجود أو من منظمة أخرى",
  assetDuplicate: "الآلة مكررة في القائمة",
  assetTaken: (wc: string) => `الآلة مرتبطة بمركز آخر: ${wc}`,
  employeeInvalid: "الموظف غير نشط أو من منظمة أخرى",
  employeeDuplicate: "الموظف مكرر في القائمة",
  orgLocked: "لا يمكن تغيير المنظمة لمركز مستخدم",
  inUse: "المركز مستخدم؛ يمكنك إلغاء تنشيطه",
} as const;

// Letters (any script) + digits + - _
const CODE_RE = /^[\p{L}\p{N}_-]+$/u;

/** WC-1…WC-8 (+ WC-9 when `usageCount` > 0 and the organization changed). */
export function validateWorkCenter(
  draft: WorkCenterDraft,
  ctx: { others: WorkCenter[]; reference: ReferenceData; original?: WorkCenter; usageCount?: number },
): WorkCenterErrors {
  const e: WorkCenterErrors = {};
  const others = ctx.others.filter((w) => w.id !== draft.id && w.organizationId === draft.organizationId);
  const code = draft.code.trim();
  const name = draft.name.trim();

  // WC-1, WC-2
  if (!code) e.code = WC_MSG.required;
  else if (code.length > 50) e.code = WC_MSG.codeLength;
  else if (!CODE_RE.test(code)) e.code = WC_MSG.codeFormat;
  else if (others.some((w) => w.code.trim().toLowerCase() === code.toLowerCase())) e.code = WC_MSG.codeTaken;

  if (!name) e.name = WC_MSG.required;
  else if (name.length > 200) e.name = WC_MSG.nameLength;
  else if (others.some((w) => w.name.trim() === name)) e.name = WC_MSG.nameTaken;

  if (!draft.organizationId) e.organizationId = WC_MSG.required;
  // WC-9
  else if (ctx.original && ctx.original.organizationId !== draft.organizationId && (ctx.usageCount ?? 0) > 0) e.organizationId = WC_MSG.orgLocked;

  // WC-3
  if (!draft.costCenterId) e.costCenterId = WC_MSG.required;
  else {
    const cc = ctx.reference.costCenters.find((c) => c.id === draft.costCenterId);
    if (!cc || !cc.isActive || cc.organizationId !== draft.organizationId) e.costCenterId = WC_MSG.costCenterInvalid;
  }

  // WC-4
  if (draft.zoneId) {
    const z = ctx.reference.zones.find((x) => x.id === draft.zoneId);
    if (!z || !z.isActive || z.organizationId !== draft.organizationId) e.zoneId = WC_MSG.zoneInvalid;
  }

  // WC-5, WC-6
  const nonNeg = (k: "setupMinutes" | "cleanupMinutes" | "laborRatePerHour" | "machineRatePerHour" | "defaultWorkers") => {
    const v = draft[k] as number | null;
    if (v === null || v === undefined || Number.isNaN(v)) e[k] = WC_MSG.required;
    else if (v < 0) e[k] = WC_MSG.min0;
  };
  nonNeg("defaultWorkers");
  nonNeg("setupMinutes");
  nonNeg("cleanupMinutes");
  nonNeg("laborRatePerHour");
  nonNeg("machineRatePerHour");
  if (!e.defaultWorkers && !Number.isInteger(draft.defaultWorkers)) e.defaultWorkers = WC_MSG.integer;

  // WC-7
  const eqRows: Record<number, string> = {};
  const seenAssets = new Set<string>();
  draft.equipment.forEach((row, i) => {
    if (!row.assetId) return void (eqRows[i] = WC_MSG.required);
    const asset = ctx.reference.fixedAssets.find((a) => a.id === row.assetId);
    if (!asset || asset.organizationId !== draft.organizationId) return void (eqRows[i] = WC_MSG.assetInvalid);
    if (seenAssets.has(row.assetId)) return void (eqRows[i] = WC_MSG.assetDuplicate);
    seenAssets.add(row.assetId);
    const owner = ctx.others.find((w) => w.id !== draft.id && w.equipment.some((x) => x.assetId === row.assetId));
    if (owner) eqRows[i] = WC_MSG.assetTaken(owner.name);
  });
  if (Object.keys(eqRows).length) e.equipmentRows = eqRows;

  // WC-8
  const empRows: Record<number, string> = {};
  const seenEmp = new Set<string>();
  draft.allowedEmployees.forEach((row, i) => {
    if (!row.employeeId) return void (empRows[i] = WC_MSG.required);
    const emp = ctx.reference.employees.find((x) => x.id === row.employeeId);
    if (!emp || !emp.isActive || emp.organizationId !== draft.organizationId) return void (empRows[i] = WC_MSG.employeeInvalid);
    if (seenEmp.has(row.employeeId)) return void (empRows[i] = WC_MSG.employeeDuplicate);
    seenEmp.add(row.employeeId);
  });
  if (Object.keys(empRows).length) e.employeeRows = empRows;

  return e;
}

export const hasErrors = (e: WorkCenterErrors) => Object.keys(e).length > 0;

/** A record that refers to work centers (operation template, BOM operation, order, document, overhead rule …). */
export interface WorkCenterUsage {
  kind: string; // Arabic label of the source, e.g. "عملية BOM"
  id: string;
  label: string; // e.g. "BOM عصير البرتقال · 20 تعبئة"
  href?: string;
}

/** WC-10: usages decide whether a center may be deleted. */
export function canDeleteWorkCenter(usages: WorkCenterUsage[]): { ok: true } | { ok: false; reason: string } {
  return usages.length === 0 ? { ok: true } : { ok: false, reason: WC_MSG.inUse };
}

/** Only the two rate fields — what an accountant may change (EditRates without Edit). */
export const RATE_FIELDS = ["laborRatePerHour", "machineRatePerHour"] as const;

export function emptyWorkCenter(organizationId: string): WorkCenterDraft {
  return {
    code: "",
    name: "",
    organizationId,
    type: "line",
    zoneId: null,
    responsibleUserId: null,
    isActive: true,
    notes: "",
    costCenterId: "",
    defaultWorkers: 0,
    setupMinutes: 0,
    cleanupMinutes: 0,
    laborRatePerHour: 0,
    machineRatePerHour: 0,
    equipment: [],
    allowedEmployees: [],
  };
}
