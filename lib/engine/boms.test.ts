import { describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import opSeed from "@/mock-data/manufacturing/operations.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import items from "@/mock-data/reference/items.json";
import organization from "@/mock-data/reference/organization.json";
import uoms from "@/mock-data/reference/uoms.json";
import warehouses from "@/mock-data/reference/warehouses.json";
import type { Bom, Operation, WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";
import { activationBlockers, BOM_MSG, canDeleteBom, errorList, hasErrors, nextVersion, operationFromTemplate, validateBom } from "./boms";

const boms = bomSeed as Bom[];
const reference = { organization, items, uoms, warehouses } as unknown as ReferenceData;
const ctx = { boms, reference, workCenters: wcSeed as WorkCenter[], operations: opSeed as Operation[] };
const juice = () => structuredClone(boms.find((b) => b.id === "bom-oj250-1")!);
const draftOf = (b: Bom): Bom => ({ ...b, status: "draft", isDefault: false });

describe("validateBom", () => {
  it("accepts every seed BOM", () => {
    for (const b of boms) expect(errorList(validateBom(b, { ...ctx, original: b })), b.id).toEqual([]);
  });

  it("BOM-1: rejects the product as its own component", () => {
    const b = draftOf(juice());
    b.components.push({ ...b.components[1], id: "self", itemId: "itm-oj250", uomId: "uom-can" });
    expect(validateBom(b, ctx).components.self.itemId).toBe(BOM_MSG.selfComponent);
  });

  it("BOM-1: rejects a cycle through another BOM", () => {
    const conc = draftOf(structuredClone(boms.find((b) => b.id === "bom-oconc-1")!));
    conc.components.push({ ...conc.components[0], id: "loop", itemId: "itm-oj250", uomId: "uom-can", substitutes: [], bomOperationSeq: null });
    const e = validateBom(conc, ctx);
    expect(e.general[0]).toContain("حلقة");
    expect(e.components.loop.itemId).toContain("حلقة");
  });

  it("BOM-4: by-product shares above 100%", () => {
    const b = draftOf(structuredClone(boms.find((x) => x.id === "bom-oconc-1")!));
    b.byProducts[0].costSharePct = 60;
    b.byProducts.push({ ...b.byProducts[0], id: "bp2", itemId: "itm-pomace" });
    expect(validateBom(b, ctx).general).toContain(BOM_MSG.byProductShare);
  });

  it("BOM-6: the same item twice on one operation", () => {
    const b = draftOf(juice());
    b.components.push({ ...b.components[1], id: "dup" });
    expect(validateBom(b, ctx).components.dup.itemId).toBe(BOM_MSG.duplicateForOperation);
  });

  it("BOM-8: a phantom carries no operations or product scrap", () => {
    const b = draftOf(structuredClone(boms.find((x) => x.id === "bom-packkit-1")!));
    b.operations = [juice().operations[0]];
    b.productScrapPct = 2;
    const e = validateBom(b, ctx);
    expect(e.general).toContain(BOM_MSG.phantomOps);
    expect(e.header.productScrapPct).toBe(BOM_MSG.phantomScrap);
  });

  it("BOM-11: tolerance only for the strict policy", () => {
    const b = draftOf(juice());
    b.consumptionPolicy = "flexible";
    expect(validateBom(b, ctx).header.issueTolerancePct).toBe(BOM_MSG.toleranceStrictOnly);
  });

  it("BOM-12: every operation needs a work center", () => {
    const b = draftOf(juice());
    b.operations[1].workCenterId = "";
    expect(validateBom(b, ctx).operations[b.operations[1].id].workCenterId).toBe(BOM_MSG.workCenterRequired);
  });

  it("BOM-13: substitute rules", () => {
    const b = draftOf(structuredClone(boms.find((x) => x.id === "bom-oconc-1")!));
    const c = b.components[0];
    c.substitutes.push({ itemId: "itm-orange", equivalentQty: 1, uomId: "uom-kg", priority: 1, notes: "" });
    c.substitutes.push({ itemId: "itm-packkit", equivalentQty: 0, uomId: "uom-kit", priority: 3, notes: "" });
    const e = validateBom(b, ctx);
    expect(e.substitutes[`${c.id}:1`].itemId).toBe(BOM_MSG.subSameAsOriginal);
    expect(e.substitutes[`${c.id}:1`].priority).toBe(BOM_MSG.subPriorityDuplicate);
    expect(e.substitutes[`${c.id}:2`].itemId).toBe(BOM_MSG.subPhantom);
    expect(e.substitutes[`${c.id}:2`].equivalentQty).toBe(BOM_MSG.qtyPositive);
  });

  it("BOM-14: a service item cannot be a component; BOM-5: unit must be the item's", () => {
    const b = draftOf(juice());
    b.components[1].itemId = "itm-maint";
    b.components[0].uomId = "uom-kg";
    const e = validateBom(b, ctx);
    expect(e.components[b.components[1].id].itemId).toBe(BOM_MSG.serviceItem);
    expect(e.components[b.components[0].id].uomId).toBe(BOM_MSG.uomNotOfItem);
  });

  it("code: shared by versions of one product, not across products", () => {
    const b = draftOf(juice());
    b.id = "new";
    b.version = 3;
    expect(validateBom(b, ctx).header.code).toBeUndefined();
    b.code = "BOM-MJ-250";
    expect(validateBom(b, ctx).header.code).toBe(BOM_MSG.codeTakenOtherProduct);
  });
});

describe("lifecycle helpers", () => {
  it("BOM-7: no activation without components or outside draft", () => {
    const b = draftOf(juice());
    b.components = [];
    expect(activationBlockers(b, ctx)).toContain(BOM_MSG.noComponents);
    expect(activationBlockers(juice(), ctx)).toEqual([BOM_MSG.notDraft]);
    expect(activationBlockers(boms.find((x) => x.id === "bom-mj250-3")!, ctx)).toEqual([]);
  });

  it("BOM-10: only unused drafts can be deleted", () => {
    expect(canDeleteBom(juice(), 0).ok).toBe(false);
    expect(canDeleteBom(draftOf(juice()), 0).ok).toBe(true);
    expect(canDeleteBom(draftOf(juice()), 1)).toEqual({ ok: false, reason: BOM_MSG.inUse });
  });

  it("versions count per product", () => {
    expect(nextVersion(boms, "itm-oj250")).toBe(3);
    expect(nextVersion(boms, "itm-mj250")).toBe(4);
    expect(nextVersion(boms, "itm-new")).toBe(1);
  });

  it("BOM-12: a template copies its values; without a default center it proposes the previous one", () => {
    const ops = opSeed as Operation[];
    const existing = juice().operations;
    const filling = operationFromTemplate(ops.find((o) => o.id === "op-filling")!, existing, "x");
    expect(filling).toMatchObject({ seq: 30, workCenterId: "wc-filling", runMinutes: 18, workers: 4, machineMinutes: 18 });
    const drying = operationFromTemplate(ops.find((o) => o.id === "op-drying")!, existing, "y");
    expect(drying.workCenterId).toBe("wc-filling");
    expect(hasErrors(validateBom({ ...draftOf(juice()), operations: [...existing, drying] }, ctx))).toBe(false);
  });
});
