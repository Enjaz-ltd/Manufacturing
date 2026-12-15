import { describe, expect, it } from "vitest";
import reference from "@/mock-data/reference/organization.json";
import accounts from "@/mock-data/reference/accounts.json";
import costCenters from "@/mock-data/reference/cost-centers.json";
import employees from "@/mock-data/reference/employees.json";
import fixedAssets from "@/mock-data/reference/fixed-assets.json";
import zones from "@/mock-data/reference/zones.json";
import seed from "@/mock-data/manufacturing/work-centers.json";
import type { WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";
import { canDeleteWorkCenter, emptyWorkCenter, validateWorkCenter, WC_MSG, type WorkCenterDraft } from "./work-centers";

const ref = { organization: reference, accounts, costCenters, employees, fixedAssets, zones } as unknown as ReferenceData;
const centers = seed as WorkCenter[];

const valid = (): WorkCenterDraft => ({
  ...emptyWorkCenter("org-hq"),
  code: "WC-NEW",
  name: "خط جديد",
  costCenterId: "cc-fill",
  defaultWorkers: 2,
  laborRatePerHour: 20,
  machineRatePerHour: 50,
});

describe("validateWorkCenter", () => {
  it("accepts a valid draft and the walkthrough centers", () => {
    expect(validateWorkCenter(valid(), { others: centers, reference: ref })).toEqual({});
    for (const wc of centers.filter((w) => w.isActive)) expect(validateWorkCenter(wc, { others: centers, reference: ref, original: wc })).toEqual({});
  });
  it("WC-1 unique code and name", () => {
    const e = validateWorkCenter({ ...valid(), code: "wc-fill", name: "خط التعبئة" }, { others: centers, reference: ref });
    expect(e.code).toBe(WC_MSG.codeTaken);
    expect(e.name).toBe(WC_MSG.nameTaken);
  });
  it("WC-2 code format", () => {
    expect(validateWorkCenter({ ...valid(), code: "WC 01" }, { others: centers, reference: ref }).code).toBe(WC_MSG.codeFormat);
    expect(validateWorkCenter({ ...valid(), code: "خط_1-أ" }, { others: centers, reference: ref }).code).toBeUndefined();
  });
  it("WC-3 cost center required", () => {
    expect(validateWorkCenter({ ...valid(), costCenterId: "" }, { others: centers, reference: ref }).costCenterId).toBe(WC_MSG.required);
  });
  it("WC-5 non-negative and integer workers", () => {
    const e = validateWorkCenter({ ...valid(), setupMinutes: -1, defaultWorkers: 1.5 }, { others: centers, reference: ref });
    expect(e.setupMinutes).toBe(WC_MSG.min0);
    expect(e.defaultWorkers).toBe(WC_MSG.integer);
  });
  it("WC-7 machine belongs to one center only, no duplicates", () => {
    const e = validateWorkCenter({ ...valid(), equipment: [{ assetId: "fa-filler" }, { assetId: "fa-blower" }, { assetId: "fa-blower" }] }, { others: centers, reference: ref });
    expect(e.equipmentRows?.[0]).toBe(WC_MSG.assetTaken("خط التعبئة"));
    expect(e.equipmentRows?.[1]).toBe(WC_MSG.assetTaken("خط قناني PET"));
    expect(e.equipmentRows?.[2]).toBe(WC_MSG.assetDuplicate);
  });
  it("WC-8 inactive employee rejected", () => {
    const e = validateWorkCenter({ ...valid(), allowedEmployees: [{ employeeId: "emp-mahdi" }] }, { others: centers, reference: ref });
    expect(e.employeeRows?.[0]).toBe(WC_MSG.employeeInvalid);
  });
  it("WC-10 delete blocked when used", () => {
    expect(canDeleteWorkCenter([]).ok).toBe(true);
    expect(canDeleteWorkCenter([{ kind: "عملية BOM", id: "x", label: "x" }])).toEqual({ ok: false, reason: WC_MSG.inUse });
  });
});
