import { describe, expect, it } from "vitest";
import { auditFor, diffChanges } from "./audit";

describe("diffChanges", () => {
  it("reports only labelled fields that changed", () => {
    const before = { name: "خط التعبئة", workerRate: 20, isActive: true, staff: ["a"] };
    const after = { name: "خط التعبئة", workerRate: 22, isActive: false, staff: ["a", "b"] };
    expect(diffChanges(before, after, { name: "الاسم", workerRate: "تكلفة ساعة العامل", isActive: "نشط", staff: "الموظفون" })).toEqual([
      { field: "تكلفة ساعة العامل", from: 20, to: 22 },
      { field: "نشط", from: "نعم", to: "لا" },
      { field: "الموظفون", from: "1 عنصر", to: "2 عنصر" },
    ]);
  });
});

describe("auditFor", () => {
  it("filters by entity and sorts newest first", () => {
    const base = { action: "edit", label: "", userId: "u", userName: "u", role: "super_admin" as const };
    const list = [
      { ...base, id: "1", entity: "wc", entityId: "x", at: "2026-12-14T08:00:00" },
      { ...base, id: "2", entity: "wc", entityId: "x", at: "2026-12-15T08:00:00" },
      { ...base, id: "3", entity: "op", entityId: "x", at: "2026-12-15T09:00:00" },
    ];
    expect(auditFor(list, "wc", "x").map((e) => e.id)).toEqual(["2", "1"]);
  });
});
