import { describe, expect, it } from "vitest";
import bomSeed from "@/mock-data/manufacturing/boms.json";
import rateSeed from "@/mock-data/manufacturing/overhead-rates.json";
import wcSeed from "@/mock-data/manufacturing/work-centers.json";
import accounts from "@/mock-data/reference/accounts.json";
import costCenters from "@/mock-data/reference/cost-centers.json";
import itemGroups from "@/mock-data/reference/item-groups.json";
import itemSeed from "@/mock-data/reference/items.json";
import uomSeed from "@/mock-data/reference/uoms.json";
import type { Bom, OverheadRate, WorkCenter } from "@/lib/types/manufacturing";
import type { Item, ReferenceData, Uom } from "@/lib/types/reference";
import { estimateBomCost, overheadBasesOf } from "./bom-cost";
import { computeOverhead, emptyOverheadRate, OH_MSG, selectRule, validateOverheadRate } from "./overhead";

const rates = rateSeed as OverheadRate[];
const items = itemSeed as Item[];
const workCenters = wcSeed as WorkCenter[];
const ctx = { boms: bomSeed as Bom[], items, uoms: uomSeed as Uom[], workCenters };
const item = (id: string) => items.find((i) => i.id === id)!;
const reference = { items, itemGroups, accounts, costCenters } as unknown as ReferenceData;

function overheadFor(bomId: string, qty: number, rs = rates) {
  const bom = ctx.boms.find((b) => b.id === bomId)!;
  const cost = estimateBomCost(bom, ctx, { qty, mode: "current" });
  return computeOverhead(rs, { organizationId: "org-hq", product: item(bom.productItemId), workOrders: overheadBasesOf(cost), materialCost: cost.totals.materials, producedQty: qty });
}
const byCode = (lines: ReturnType<typeof computeOverhead>) => Object.fromEntries(lines.map((l) => [l.code, [l.baseAmount, l.amount]]));

describe("computeOverhead (OH-5…OH-8)", () => {
  it("walkthrough: 1000 cans → electricity 10 h × 16 = 160, admin 10% × 440 = 44", () => {
    expect(byCode(overheadFor("bom-oj250-1", 1000))).toEqual({ "OH-ELEC": [10, 160], "OH-ADMIN": [440, 44] });
  });

  it("walkthrough: 150 L concentrate → electricity 2.5 h = 40, admin 10% × 100 = 10", () => {
    expect(byCode(overheadFor("bom-oconc-1", 150))).toEqual({ "OH-ELEC": [2.5, 40], "OH-ADMIN": [100, 10] });
  });

  it("a product rule on one basis replaces only that basis; others keep their general rules", () => {
    const lines = byCode(overheadFor("bom-aj1l-1", 100));
    expect(lines["OH-ELEC-AJ"]).toBeDefined();
    expect(lines["OH-ELEC"]).toBeUndefined();
    expect(lines["OH-ADMIN"]).toBeDefined();
    // work-center rule applies to the washing work order only
    expect(lines["OH-WATER"][0]).toBeGreaterThan(0);
  });

  it("category rule on material cost (gift boxes)", () => {
    const lines = overheadFor("bom-mixbox-1", 1);
    expect(lines.map((l) => l.code)).toEqual(["OH-GIFT"]);
    expect(lines[0].amount).toBeCloseTo(lines[0].baseAmount * 0.02, 2);
  });

  it("selectRule reports the overridden general rules", () => {
    const r = selectRule(rates, "machine_hours", { product: item("itm-aj1l"), workCenterId: "wc-pet" });
    expect(r.rule?.code).toBe("OH-ELEC-AJ");
    expect(r.skipped.map((x) => x.code)).toEqual(["OH-ELEC"]);
  });

  it("inactive rules never apply", () => {
    const r = selectRule(rates, "machine_hours", { product: item("itm-oj250"), workCenterId: "wc-boiler" });
    expect(r.rule?.code).toBe("OH-ELEC");
  });
});

describe("validateOverheadRate (OH-1…OH-3)", () => {
  const v = (d: ReturnType<typeof emptyOverheadRate>) => validateOverheadRate(d, { others: rates, reference, workCenters });
  it("OH-2: a second active rule for the same basis and scope", () => {
    const d = { ...emptyOverheadRate("org-hq"), code: "OH-NEW", name: "كهرباء إضافية", basis: "machine_hours" as const, rate: 5, absorptionAccount: "5930" };
    expect(v(d).basis).toBe(OH_MSG.duplicateActive);
    expect(v({ ...d, isActive: false }).basis).toBeUndefined();
    expect(v({ ...d, scope: "product", scopeRefId: "itm-mj250" }).basis).toBeUndefined();
  });
  it("OH-1 / OH-3", () => {
    const e = v({ ...emptyOverheadRate("org-hq"), code: "OH-ELEC", name: "x", rate: 0, scope: "work_center", absorptionAccount: "5990" });
    expect(e.code).toBe(OH_MSG.codeTaken);
    expect(e.rate).toBe(OH_MSG.ratePositive);
    expect(e.scopeRefId).toBe(OH_MSG.scopeRefRequired);
    expect(e.absorptionAccount).toBe(OH_MSG.accountInvalid);
  });
});
