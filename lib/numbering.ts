/** Document numbering: PREFIX-YYYY-NNNNNN (e.g. MO-2026-000001). Pure. */
export const DOC_PREFIXES = {
  productionOrder: "MO",
  confirmation: "CNF",
  goodsIssue: "GI",
  goodsReceipt: "GR",
  closing: "CLS",
  journal: "JE",
  workCenter: "WC",
  operation: "OP",
  bom: "BOM",
  overheadRate: "OH",
  batch: "B",
} as const;

export type DocKind = keyof typeof DOC_PREFIXES;
export type Counters = Partial<Record<DocKind, number>>;

export function formatDocNumber(kind: DocKind, year: number, seq: number): string {
  return `${DOC_PREFIXES[kind]}-${year}-${String(seq).padStart(6, "0")}`;
}

/** Returns the next number and the updated counters (does not mutate). */
export function nextDocNumber(counters: Counters, kind: DocKind, year: number): { number: string; counters: Counters } {
  const seq = (counters[kind] ?? 0) + 1;
  return { number: formatDocNumber(kind, year, seq), counters: { ...counters, [kind]: seq } };
}

/** Highest sequence already used in a list of numbers of one kind (to seed counters from data). */
export function maxSequence(numbers: string[], kind: DocKind): number {
  const re = new RegExp(`^${DOC_PREFIXES[kind]}-\\d{4}-(\\d+)$`);
  return numbers.reduce((m, n) => {
    const hit = re.exec(n);
    return hit ? Math.max(m, Number(hit[1])) : m;
  }, 0);
}
