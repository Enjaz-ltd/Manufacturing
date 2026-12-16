/** Confirmation KPIs (spec-confirmations §6). Pure functions. */
import type { OperationConfirmation, ProductionOrder } from "@/lib/types/manufacturing";
import { round2 } from "./costing";

/** A correction counts negative. */
export const signedConfirmation = (c: Pick<OperationConfirmation, "isCorrection">, v: number) => (c.isCorrection ? -v : v);

export interface ConfirmationKpis {
  hoursToday: number;
  hoursMonth: number;
  /** Scrap ÷ (good + scrap) of the month, % */
  scrapPct: number | null;
  /** Planned ÷ actual labor hours of the confirmed work, % */
  efficiency: number | null;
  efficiencyByCenter: { workCenterId: string; efficiency: number }[];
  absorptionMonth: number;
}

/** Planned labor hours of the confirmed share of each work order against the hours actually confirmed. */
function efficiencyOf(orders: ProductionOrder[]) {
  const by = new Map<string, { planned: number; actual: number }>();
  for (const o of orders)
    for (const w of o.workOrders) {
      const actual = w.actual.runH || w.actual.machineH;
      const done = w.actual.good + w.actual.scrap;
      if (actual <= 0 || done <= 0 || o.qty <= 0) continue;
      const planned = (w.workers > 0 ? w.plannedRunH * w.workers : w.plannedMachineH || w.plannedRunH) * Math.min(1, done / o.qty);
      const e = by.get(w.workCenterId) ?? { planned: 0, actual: 0 };
      e.planned += planned;
      e.actual += actual;
      by.set(w.workCenterId, e);
    }
  return by;
}

export function confirmationKpis(confirmations: OperationConfirmation[], orders: ProductionOrder[], today: string): ConfirmationKpis {
  const month = confirmations.filter((c) => c.date.startsWith(today.slice(0, 7)));
  const sum = (list: OperationConfirmation[], f: (c: OperationConfirmation) => number) => round2(list.reduce((s, c) => s + signedConfirmation(c, f(c)), 0));
  const good = sum(month, (c) => c.goodQty);
  const scrap = sum(month, (c) => c.scrapQty);
  const eff = efficiencyOf(orders);
  const totals = [...eff.values()].reduce((t, e) => ({ planned: t.planned + e.planned, actual: t.actual + e.actual }), { planned: 0, actual: 0 });
  return {
    hoursToday: sum(confirmations.filter((c) => c.date === today), (c) => c.laborH),
    hoursMonth: sum(month, (c) => c.laborH),
    scrapPct: good + scrap > 0 ? round2((scrap / (good + scrap)) * 100) : null,
    efficiency: totals.actual > 0 ? round2((totals.planned / totals.actual) * 100) : null,
    efficiencyByCenter: [...eff.entries()].filter(([, e]) => e.actual > 0).map(([workCenterId, e]) => ({ workCenterId, efficiency: round2((e.planned / e.actual) * 100) })),
    absorptionMonth: sum(month, (c) => c.amount),
  };
}
