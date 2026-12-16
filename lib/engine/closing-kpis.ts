/**
 * Closing KPIs (spec-closing §6): produced orders waiting to be closed (and the oldest), net variances
 * and abnormal scrap of the month (reopen corrections negative), WIP of the orders not closed.
 * Pure TypeScript, no React.
 */
import type { ManufacturingSettings, ProductionOrder } from "@/lib/types/manufacturing";
import { round2 } from "./costing";
import { netVariance, orderWip, signedClosing, type ClosingWorld } from "./closing";

export interface ClosingKpis {
  awaiting: number;
  oldest: ProductionOrder | null;
  netMonth: number;
  scrapMonth: number;
  openWip: number;
}

export function closingKpis(world: ClosingWorld, settings: Pick<ManufacturingSettings, "wipAccount">, today: string): ClosingKpis {
  const month = today.slice(0, 7);
  const produced = world.orders.filter((o) => o.status === "produced").sort((a, b) => (a.producedAt ?? "").localeCompare(b.producedAt ?? ""));
  const monthly = world.closings.filter((c) => c.date.startsWith(month));
  const open = world.orders.filter((o) => o.status === "released" || o.status === "in_progress" || o.status === "produced");
  return {
    awaiting: produced.length,
    oldest: produced[0] ?? null,
    netMonth: round2(monthly.reduce((s, c) => s + signedClosing(c) * netVariance(c), 0)),
    scrapMonth: round2(monthly.reduce((s, c) => s + signedClosing(c) * c.settlement.scrap, 0)),
    openWip: round2(open.reduce((s, o) => s + orderWip(world, { settings }, o.id).balance, 0)),
  };
}
