/**
 * Journal entries of the stock documents (spec-closing §4, map 1, 2, 4, 6). Pure TypeScript, no React.
 * Every entry is in the base currency, dated like the document and carries the production order number.
 */
import type { JournalEntry, JournalLine } from "@/lib/types/inventory";
import type { Warehouse } from "@/lib/types/reference";
import { round2 } from "./costing";

export const POST_MSG = {
  issue: "صرف مواد للإنتاج",
  receipt: "استلام إنتاج",
  byProduct: "استلام منتج ثانوي",
  return: "إرجاع مكوّنات",
  other: "إدخال مخزني (شراء)",
  wip: "إنتاج تحت التشغيل",
  supplier: "الموردون",
  correction: (n: string) => `تصحيح ${n}`,
} as const;

/** Purchase-side counter account of a simplified other receipt. */
export const SUPPLIERS_ACCOUNT = "2110";

export interface AmountLine {
  warehouseId: string;
  amount: number;
  memo?: string;
}

/** Sums amounts per inventory account (warehouse account, §12). */
function byAccount(lines: AmountLine[], warehouses: Warehouse[], memo: string): { account: string; amount: number; memo: string }[] {
  const map = new Map<string, number>();
  for (const l of lines) {
    const acc = warehouses.find((w) => w.id === l.warehouseId)?.inventoryAccount ?? "—";
    map.set(acc, (map.get(acc) ?? 0) + l.amount);
  }
  return [...map].map(([account, amount]) => ({ account, amount: round2(amount), memo }));
}

const total = (lines: AmountLine[]) => round2(lines.reduce((s, l) => s + l.amount, 0));

/** 1 — issue: Dr WIP / Cr inventory of each warehouse. */
export function issueJournal(number: string, date: string, ref: string, lines: AmountLine[], warehouses: Warehouse[], wipAccount: string): JournalEntry {
  const out: JournalLine[] = [{ account: wipAccount, debit: total(lines), credit: 0, memo: POST_MSG.issue }];
  for (const a of byAccount(lines, warehouses, POST_MSG.issue)) out.push({ account: a.account, debit: 0, credit: a.amount, memo: a.memo });
  return { number, date, ref, lines: out };
}

/** 2 / 4 — return and receipt: Dr inventory / Cr WIP. Other receipt: Cr suppliers. */
export function receiptJournal(
  number: string,
  date: string,
  ref: string,
  lines: AmountLine[],
  warehouses: Warehouse[],
  counter: { account: string; memo: string },
  memo: string,
): JournalEntry {
  const out: JournalLine[] = byAccount(lines, warehouses, memo).map((a) => ({ account: a.account, debit: a.amount, credit: 0, memo: a.memo }));
  out.push({ account: counter.account, debit: 0, credit: total(lines), memo: counter.memo });
  return { number, date, ref, lines: out };
}

/** 6 — correction: the original entry reversed. */
export function reverseJournal(original: JournalEntry, number: string, date: string): JournalEntry {
  return {
    number,
    date,
    ref: original.ref,
    lines: original.lines.map((l) => ({ account: l.account, debit: l.credit, credit: l.debit, memo: POST_MSG.correction(original.number), ...(l.costCenterId ? { costCenterId: l.costCenterId } : {}) })),
  };
}

export const journalBalanced = (j: JournalEntry) =>
  Math.abs(round2(j.lines.reduce((s, l) => s + l.debit, 0)) - round2(j.lines.reduce((s, l) => s + l.credit, 0))) < 0.005;
