/**
 * Cross-module "where used" lookups (WC-10 and similar).
 * Each module adds its source here when it is built: operation templates,
 * BOM operations, production/work orders, confirmations, overhead rules.
 */
import type { WorkCenterUsage } from "@/lib/engine/work-centers";
import type { DataState } from "./data";

type UsageSource = (state: DataState, workCenterId: string) => WorkCenterUsage[];

/** Registered by later modules (operations, BOMs, orders …). */
const workCenterSources: UsageSource[] = [];

export function workCenterUsages(state: DataState, id: string): WorkCenterUsage[] {
  return workCenterSources.flatMap((src) => src(state, id));
}
