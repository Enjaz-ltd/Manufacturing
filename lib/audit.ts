/** Audit helpers. Pure. */
import type { AuditEntry } from "@/lib/types/common";

type Change = NonNullable<AuditEntry["changes"]>[number];
type Primitive = string | number | boolean | null | undefined;

/**
 * Field-level diff between two versions of an entity, limited to the labelled fields.
 * Booleans become "نعم"/"لا"; arrays are compared by JSON and shown as a count.
 */
export function diffChanges<T extends object>(before: T, after: T, fieldLabels: Partial<Record<keyof T, string>>): Change[] {
  const out: Change[] = [];
  for (const key of Object.keys(fieldLabels) as (keyof T)[]) {
    const a = before[key] as unknown;
    const b = after[key] as unknown;
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    out.push({ field: fieldLabels[key]!, from: show(a), to: show(b) });
  }
  return out;
}

function show(v: unknown): string | number | null {
  if (Array.isArray(v)) return `${v.length} عنصر`;
  const p = v as Primitive;
  if (p === null || p === undefined) return null;
  if (typeof p === "boolean") return p ? "نعم" : "لا";
  if (typeof p === "number" || typeof p === "string") return p;
  return JSON.stringify(p);
}

/** Entries of one entity, newest first. */
export function auditFor(entries: AuditEntry[], entity: string, entityId?: string): AuditEntry[] {
  return entries
    .filter((e) => e.entity === entity && (entityId === undefined || e.entityId === entityId))
    .sort((a, b) => b.at.localeCompare(a.at));
}
