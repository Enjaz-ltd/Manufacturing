import { describe, expect, it } from "vitest";
import qualityForms from "@/mock-data/reference/quality-forms.json";
import centers from "@/mock-data/manufacturing/work-centers.json";
import seed from "@/mock-data/manufacturing/operations.json";
import type { Operation, WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";
import { effectiveWorkers, emptyOperation, OP_MSG, setUsesMachine, validateOperation, type OperationDraft } from "./operations";

const reference = { qualityForms } as unknown as ReferenceData;
const ops = seed as Operation[];
const workCenters = centers as WorkCenter[];
const ctx = { others: ops, workCenters, reference };
const draft = (p: Partial<OperationDraft> = {}): OperationDraft => ({ ...emptyOperation("org-hq"), code: "OP-NEW", name: "عملية جديدة", runMinutes: 10, workers: 1, ...p });

describe("validateOperation", () => {
  it("accepts the walkthrough templates and the drying example", () => {
    for (const op of ops) expect(validateOperation(op, { ...ctx, original: op })).toEqual({});
    expect(ops.find((o) => o.code === "OP-MIX")?.qualityFormId).toBe("qf-brix");
  });
  it("OP-1 unique code/name and code format", () => {
    const e = validateOperation(draft({ code: "op-mix", name: "تعبئة" }), ctx);
    expect(e.code).toBe(OP_MSG.codeTaken);
    expect(e.name).toBe(OP_MSG.nameTaken);
    expect(validateOperation(draft({ code: "OP 1" }), ctx).code).toBe(OP_MSG.codeFormat);
  });
  it("OP-2 inactive default center rejected on new records", () => {
    expect(validateOperation(draft({ defaultWorkCenterId: "wc-boiler" }), ctx).defaultWorkCenterId).toBe(OP_MSG.workCenterInvalid);
  });
  it("OP-3 workers must be a non-negative integer (blank allowed)", () => {
    expect(validateOperation(draft({ workers: 1.5 }), ctx).workers).toBe(OP_MSG.integer);
    expect(validateOperation(draft({ workers: null }), ctx).workers).toBeUndefined();
  });
  it("OP-4 machine time only with the flag; toggling off clears it", () => {
    expect(validateOperation(draft({ usesMachine: false, machineMinutes: 5 }), ctx).machineMinutes).toBe(OP_MSG.machineWithoutFlag);
    expect(setUsesMachine(draft({ usesMachine: true, machineMinutes: 30 }), false).machineMinutes).toBe(0);
  });
  it("OP-5 no workers and no machine needs a wait time", () => {
    expect(validateOperation(draft({ workers: 0, usesMachine: false, waitMinutes: 0 }), ctx).waitMinutes).toBe(OP_MSG.needsWait);
    expect(validateOperation(draft({ workers: 0, usesMachine: false, waitMinutes: 30 }), ctx)).toEqual({});
    expect(validateOperation(draft({ workers: 0, usesMachine: true, machineMinutes: 45 }), ctx)).toEqual({});
  });
  it("blank workers fall back to the work center", () => {
    expect(effectiveWorkers({ workers: null }, { defaultWorkers: 3 })).toBe(3);
    expect(effectiveWorkers({ workers: 0 }, { defaultWorkers: 3 })).toBe(0);
  });
});

describe("canDeleteOperation", () => {
  it("OP-7 blocks deletion when used", async () => {
    const { canDeleteOperation } = await import("./operations");
    expect(canDeleteOperation(0).ok).toBe(true);
    expect(canDeleteOperation(2)).toEqual({ ok: false, reason: OP_MSG.inUse });
  });
});
