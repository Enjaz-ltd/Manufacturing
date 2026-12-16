"use client";

import { useMemo } from "react";
import type { ReservationMove } from "@/lib/engine/reservation";
import type { StockContext, StockWorld } from "@/lib/engine/stock-docs";
import type { ConfContext, ConfWorld } from "@/lib/engine/confirmation";
import type { ClosingContext, ClosingWorld } from "@/lib/engine/closing";
import type { JournalEntry as InvJournal } from "@/lib/types/inventory";
import type { JournalEntry } from "@/lib/types/common";
import type { Account, CostCenter } from "@/lib/types/reference";
import { useData } from "./data";

/** A correction counts negative in totals and KPIs. */
export const signedAmount = (d: { isCorrection: boolean; amount: number }) => (d.isCorrection ? -d.amount : d.amount);

/** The stock world over the store (read-only use: checks and suggestions). */
export function useStockWorld(): StockWorld {
  const orders = useData((s) => s.productionOrders);
  const balances = useData((s) => s.balances);
  const batches = useData((s) => s.batches);
  const layers = useData((s) => s.costLayers);
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  return useMemo(() => ({ orders, balances, batches, layers, issues, receipts }), [orders, balances, batches, layers, issues, receipts]);
}

export function useStockContext(): StockContext | null {
  const reference = useData((s) => s.reference);
  const boms = useData((s) => s.boms);
  const settings = useData((s) => s.settings);
  return useMemo(() => (reference && settings ? { items: reference.items, uoms: reference.uoms, warehouses: reference.warehouses, boms, settings } : null), [reference, boms, settings]);
}

/** The confirmation world (stock world + confirmations). */
export function useConfWorld(): ConfWorld {
  const world = useStockWorld();
  const confirmations = useData((s) => s.confirmations);
  return useMemo(() => ({ ...world, confirmations }), [world, confirmations]);
}

export function useConfContext(): ConfContext | null {
  const ctx = useStockContext();
  const reference = useData((s) => s.reference);
  const workCenters = useData((s) => s.workCenters);
  return useMemo(() => (ctx && reference ? { ...ctx, workCenters, employees: reference.employees, qualityForms: reference.qualityForms, periods: reference.periods } : null), [ctx, reference, workCenters]);
}

/** The shared journal view's shape, with account (and cost center) names. */
export function toJournalEntry(j: InvJournal, source: { id: string; type: string; number: string; isCorrection: boolean }, accounts: Map<string, Account>, costCenters?: Map<string, CostCenter>): JournalEntry {
  return {
    id: `${source.id}-je`,
    number: j.number,
    date: j.date,
    reference: j.ref,
    sourceType: source.type,
    sourceId: source.id,
    sourceNumber: source.number,
    isCorrection: source.isCorrection,
    lines: j.lines.map((l) => ({ account: l.account, accountName: accounts.get(l.account)?.name, debit: l.debit, credit: l.credit, memo: l.memo, costCenterId: l.costCenterId, costCenterName: l.costCenterId ? costCenters?.get(l.costCenterId)?.name : undefined })),
  };
}

/** Orders whose readiness changed with a set of automatic reservations (for the toast). */
export function reservedOrderNumbers(moves: ReservationMove[], orderNumber: (id: string) => string | undefined): { gained: string[]; lost: string[] } {
  const gained = [...new Set(moves.filter((m) => m.qty > 0).map((m) => orderNumber(m.orderId) ?? m.orderId))];
  const lost = [...new Set(moves.filter((m) => m.qty < 0).map((m) => orderNumber(m.orderId) ?? m.orderId))];
  return { gained, lost };
}


/** The closing world (confirmation world + closing documents). */
export function useClosingWorld(): ClosingWorld {
  const world = useConfWorld();
  const closings = useData((s) => s.closings);
  return useMemo(() => ({ ...world, closings }), [world, closings]);
}

export function useClosingContext(): ClosingContext | null {
  const ctx = useConfContext();
  const reference = useData((s) => s.reference);
  const rates = useData((s) => s.overheadRates);
  return useMemo(
    () => (ctx && reference ? { ...ctx, rates, sales: reference.sales ?? [], organizationId: reference.organization.id, defaultCostCenterId: reference.organization.defaultCostCenterId } : null),
    [ctx, reference, rates],
  );
}
