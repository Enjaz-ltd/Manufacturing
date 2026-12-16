"use client";

import { DateInput, FormField } from "@/components/common/form-field";
import { Input } from "@/components/ui/input";
import type { BatchInput } from "@/lib/engine/costing";
import { labels } from "@/lib/i18n/labels";
import type { Item } from "@/lib/types/reference";

const F = labels.inventory.fields;

/** GR-4: batch of a received line (code, production date, expiry for items with expiry). */
export function BatchInputFields({ item, value, onChange, disabled, compact }: { item: Item; value: BatchInput | null; onChange: (b: BatchInput) => void; disabled?: boolean; compact?: boolean }) {
  if (item.tracking !== "batch") return null;
  const v = value ?? { code: "", productionDate: "", expiryDate: null };
  const set = (patch: Partial<BatchInput>) => onChange({ ...v, ...patch });
  if (compact)
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Input className="h-8 w-40 font-mono text-xs" dir="ltr" value={v.code} disabled={disabled} onChange={(e) => set({ code: e.target.value })} aria-label={F.batchCode} />
        {item.hasExpiry && <DateInput className="h-8 w-36" value={v.expiryDate} disabled={disabled} onChange={(d) => set({ expiryDate: d || null })} />}
      </div>
    );
  return (
    <>
      <FormField label={F.batchCode} required>
        <Input className="font-mono" dir="ltr" value={v.code} disabled={disabled} onChange={(e) => set({ code: e.target.value })} />
      </FormField>
      <FormField label={F.productionDate} required>
        <DateInput value={v.productionDate} disabled={disabled} onChange={(d) => set({ productionDate: d })} />
      </FormField>
      {item.hasExpiry && (
        <FormField label={F.expiryDate} required>
          <DateInput value={v.expiryDate} disabled={disabled} onChange={(d) => set({ expiryDate: d || null })} />
        </FormField>
      )}
    </>
  );
}
