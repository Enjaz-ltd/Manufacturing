/**
 * Operation template rules (spec-operations §4). Pure functions, no React.
 */
import type { Operation, WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";
import { codeError, MD_MSG, nameError, nonNegError } from "./master-data";

export type OperationDraft = Omit<Operation, "id" | "createdAt" | "createdBy" | "updatedAt"> & { id?: string };
export type OperationErrors = Partial<Record<keyof OperationDraft, string>>;

export const OP_MSG = {
  ...MD_MSG,
  workCenterInvalid: "مركز العمل غير موجود أو غير نشط أو من منظمة أخرى",
  formInvalid: "نموذج الجودة غير موجود أو غير نشط أو من منظمة أخرى",
  machineWithoutFlag: "وقت الآلة يُقبل فقط عند تفعيل \"تستخدم آلة\"",
  needsWait: "عملية بلا عمال ولا آلة يجب أن يكون لها وقت انتظار",
  orgLocked: "لا يمكن تغيير المنظمة لعملية مستخدمة",
  inUse: "العملية مستخدمة؛ يمكنك إلغاء تنشيطها",
} as const;

export function validateOperation(
  d: OperationDraft,
  ctx: { others: Operation[]; workCenters: WorkCenter[]; reference: ReferenceData; original?: Operation; usageCount?: number },
): OperationErrors {
  const e: OperationErrors = {};
  // OP-1
  const ce = codeError(d.code, d.id, d.organizationId, ctx.others);
  if (ce) e.code = ce;
  const ne = nameError(d.name, d.id, d.organizationId, ctx.others);
  if (ne) e.name = ne;
  if (!d.organizationId) e.organizationId = OP_MSG.required;
  // OP-6
  else if (ctx.original && ctx.original.organizationId !== d.organizationId && (ctx.usageCount ?? 0) > 0) e.organizationId = OP_MSG.orgLocked;

  // OP-2 (an unchanged inactive reference on an existing record is tolerated)
  if (d.defaultWorkCenterId) {
    const wc = ctx.workCenters.find((w) => w.id === d.defaultWorkCenterId);
    const kept = ctx.original?.defaultWorkCenterId === d.defaultWorkCenterId;
    if (!wc || wc.organizationId !== d.organizationId || (!wc.isActive && !kept)) e.defaultWorkCenterId = OP_MSG.workCenterInvalid;
  }
  if (d.qualityFormId) {
    const f = ctx.reference.qualityForms.find((q) => q.id === d.qualityFormId);
    const kept = ctx.original?.qualityFormId === d.qualityFormId;
    if (!f || f.organizationId !== d.organizationId || (!f.isActive && !kept)) e.qualityFormId = OP_MSG.formInvalid;
  }

  // OP-3
  const run = nonNegError(d.runMinutes);
  if (run) e.runMinutes = run;
  const wk = nonNegError(d.workers, { integer: true, optional: true });
  if (wk) e.workers = wk;
  const wait = nonNegError(d.waitMinutes);
  if (wait) e.waitMinutes = wait;

  // OP-4
  if (d.usesMachine) {
    const m = nonNegError(d.machineMinutes);
    if (m) e.machineMinutes = m;
  } else if (d.machineMinutes) e.machineMinutes = OP_MSG.machineWithoutFlag;

  // OP-5
  if (!e.workers && !e.waitMinutes && d.workers === 0 && !d.usesMachine && !(d.waitMinutes > 0)) e.waitMinutes = OP_MSG.needsWait;

  return e;
}

export function emptyOperation(organizationId: string): OperationDraft {
  return {
    code: "",
    name: "",
    organizationId,
    defaultWorkCenterId: null,
    runMinutes: 0,
    workers: null,
    waitMinutes: 0,
    usesMachine: false,
    machineMinutes: 0,
    instructions: "",
    attachments: [],
    qualityFormId: null,
    isActive: true,
  };
}

/** OP-4: turning "uses machine" off clears the machine time. */
export function setUsesMachine(d: OperationDraft, on: boolean): OperationDraft {
  return { ...d, usesMachine: on, machineMinutes: on ? d.machineMinutes : 0 };
}

/** Effective workers: blank → the work center's default. */
export function effectiveWorkers(op: Pick<Operation, "workers">, wc?: Pick<WorkCenter, "defaultWorkers">): number | null {
  return op.workers ?? wc?.defaultWorkers ?? null;
}

/** OP-7: a template used by a BOM/order/document cannot be deleted — deactivate it instead. */
export function canDeleteOperation(usageCount: number): { ok: true } | { ok: false; reason: string } {
  return usageCount === 0 ? { ok: true } : { ok: false, reason: OP_MSG.inUse };
}
