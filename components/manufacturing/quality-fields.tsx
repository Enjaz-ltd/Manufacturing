"use client";

import { FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { Input } from "@/components/ui/input";
import { formatQty } from "@/lib/format";
import type { QualityValues } from "@/lib/types/manufacturing";
import type { QualityForm } from "@/lib/types/reference";

const range = (min?: number, max?: number) => (min !== undefined && max !== undefined ? `${formatQty(min)} – ${formatQty(max)}` : min !== undefined ? `≥ ${formatQty(min)}` : max !== undefined ? `≤ ${formatQty(max)}` : "");

/** The fields of a quality form, filled inside a confirmation (CF-3). Read-only without onChange. */
export function QualityFields({ form, value, onChange, requireAll }: { form: QualityForm; value: QualityValues | null; onChange?: (v: QualityValues) => void; requireAll?: boolean }) {
  const v = value ?? {};
  const set = (key: string, x: string | number | null) => onChange?.({ ...v, [key]: x });
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">
        {form.name} <span className="font-mono text-xs text-muted-foreground" dir="ltr">{form.code}</span>
      </p>
      <FieldGrid cols={4}>
        {form.fields.map((f) => {
          const hint = [f.unit, range(f.min, f.max)].filter(Boolean).join(" · ");
          const x = v[f.key];
          const out = f.type === "number" && x !== null && x !== undefined && x !== "" && ((f.min !== undefined && Number(x) < f.min) || (f.max !== undefined && Number(x) > f.max));
          if (!onChange)
            return (
              <ReadField key={f.key} label={f.label}>
                <span className={out ? "text-warning" : undefined}>{x === null || x === undefined || x === "" ? "—" : f.type === "number" ? `${formatQty(Number(x))} ${f.unit ?? ""}` : String(x)}</span>
              </ReadField>
            );
          return (
            <FormField key={f.key} label={f.label} required={requireAll && f.required} hint={hint || undefined}>
              {f.type === "number" ? (
                <NumberInput value={typeof x === "number" ? x : x ? Number(x) : null} onChange={(n) => set(f.key, n)} invalid={out} />
              ) : f.type === "select" ? (
                <SearchableSelect value={(x as string) ?? null} onChange={(s) => set(f.key, s)} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} />
              ) : (
                <Input value={(x as string) ?? ""} onChange={(e) => set(f.key, e.target.value)} />
              )}
            </FormField>
          );
        })}
      </FieldGrid>
    </div>
  );
}
