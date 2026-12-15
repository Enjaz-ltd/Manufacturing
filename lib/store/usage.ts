/**
 * Cross-module "where used" lookups (WC-10, OP-7 and similar).
 * Each module adds its sources here when it is built: BOM operations,
 * production/work orders, confirmations, overhead rules.
 */
import type { WorkCenterUsage } from "@/lib/engine/work-centers";
import { labels } from "@/lib/i18n/labels";
import type { DataState } from "./data";

export type Usage = WorkCenterUsage;
type UsageSource = (state: DataState, id: string) => Usage[];

const workCenterSources: UsageSource[] = [
  // Operation templates that propose this center as their default.
  (s, id) =>
    s.operations
      .filter((o) => o.defaultWorkCenterId === id)
      .map((o) => ({ kind: labels.operations.single, id: o.id, label: `${o.code} — ${o.name}`, href: `/manufacturing/operations/${o.id}` })),
];

/** Registered by later modules (BOMs, orders, documents). */
const operationSources: UsageSource[] = [];

export function workCenterUsages(state: DataState, id: string): Usage[] {
  return workCenterSources.flatMap((src) => src(state, id));
}

export function operationUsages(state: DataState, id: string): Usage[] {
  return operationSources.flatMap((src) => src(state, id));
}
