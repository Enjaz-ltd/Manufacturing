/**
 * Cross-module "where used" lookups (WC-10, OP-7, BOM-10 and similar).
 * Each module adds its sources here when it is built: BOM operations,
 * production/work orders, confirmations, overhead rules.
 */
import type { WorkCenterUsage } from "@/lib/engine/work-centers";
import { labels } from "@/lib/i18n/labels";
import type { Bom } from "@/lib/types/manufacturing";
import type { DataState } from "./data";

export type Usage = WorkCenterUsage;
type UsageSource = (state: DataState, id: string) => Usage[];

const bomUsage = (b: Bom): Usage => ({
  kind: `${labels.boms.single} (${labels.boms.statuses[b.status]})`,
  id: b.id,
  label: `${b.code} v${b.version} — ${b.name}`,
  href: `/manufacturing/boms/${b.id}`,
});

const workCenterSources: UsageSource[] = [
  // Operation templates that propose this center as their default.
  (s, id) =>
    s.operations
      .filter((o) => o.defaultWorkCenterId === id)
      .map((o) => ({ kind: labels.operations.single, id: o.id, label: `${o.code} — ${o.name}`, href: `/manufacturing/operations/${o.id}` })),
  // BOM operations routed to this center.
  (s, id) => s.boms.filter((b) => b.operations.some((o) => o.workCenterId === id)).map(bomUsage),
];

const operationSources: UsageSource[] = [
  // BOM operations copied from this template.
  (s, id) => s.boms.filter((b) => b.operations.some((o) => o.operationId === id)).map(bomUsage),
];

/** Documents whose fixed overhead lines used a rate (production orders, closings — registered later). */
const overheadRateSources: UsageSource[] = [];

/** Documents that pin a BOM (production orders — registered by module 5). */
const bomSources: UsageSource[] = [];

export function workCenterUsages(state: DataState, id: string): Usage[] {
  return workCenterSources.flatMap((src) => src(state, id));
}

export function operationUsages(state: DataState, id: string): Usage[] {
  return operationSources.flatMap((src) => src(state, id));
}

/** BOM-10: documents using this BOM (blocks deletion). */
export function bomUsages(state: DataState, id: string): Usage[] {
  return bomSources.flatMap((src) => src(state, id));
}

/** BOMs that use an item as a component or substitute (where-used of a product). */
export function bomsUsingItem(state: Pick<DataState, "boms">, itemId: string): Bom[] {
  return state.boms.filter((b) => b.components.some((c) => c.itemId === itemId || c.substitutes.some((s) => s.itemId === itemId)));
}

/** OH-4: documents a rate was applied to (blocks deletion). */
export function overheadRateUsages(state: DataState, id: string): Usage[] {
  return overheadRateSources.flatMap((src) => src(state, id));
}
