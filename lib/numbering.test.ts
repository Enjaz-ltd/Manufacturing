import { describe, expect, it } from "vitest";
import { formatDocNumber, maxSequence, nextDocNumber } from "./numbering";

describe("document numbering", () => {
  it("formats PREFIX-YYYY-NNNNNN", () => {
    expect(formatDocNumber("productionOrder", 2026, 1)).toBe("MO-2026-000001");
    expect(formatDocNumber("journal", 2026, 210)).toBe("JE-2026-000210");
  });
  it("increments per kind without mutating", () => {
    const c = { productionOrder: 14 };
    const r = nextDocNumber(c, "productionOrder", 2026);
    expect(r.number).toBe("MO-2026-000015");
    expect(r.counters.productionOrder).toBe(15);
    expect(c.productionOrder).toBe(14);
    expect(nextDocNumber(r.counters, "goodsIssue", 2026).number).toBe("GI-2026-000001");
  });
  it("finds the max sequence in existing numbers", () => {
    expect(maxSequence(["MO-2026-000003", "MO-2026-000012", "GI-2026-000099"], "productionOrder")).toBe(12);
  });
});
