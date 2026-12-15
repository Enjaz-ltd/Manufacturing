"use client";

import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AccountSelect, CostCenterSelect, ItemSelect, WorkCenterSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { DocumentLayout } from "@/components/documents/document-layout";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { emptyOverheadRate, isPercentBasis, OH_MSG, validateOverheadRate, type OverheadRateDraft } from "@/lib/engine/overhead";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan } from "@/lib/store/session";
import { overheadRateUsages } from "@/lib/store/usage";
import type { OverheadBasis, OverheadRate, OverheadScope } from "@/lib/types/manufacturing";
import { OverheadSimulator } from "./overhead-parts";

const L = labels.overheadRates;
const F = L.fields;
const options = (m: Record<string, string>) => Object.entries(m).map(([value, label]) => ({ value, label }));

export function OverheadRateForm({ original }: { original?: OverheadRate }) {
  const router = useRouter();
  const state = useData();
  const save = useData((s) => s.saveOverheadRate);
  const lk = useLookups();
  const isNew = !original;
  const allowed = useCan(isNew ? "Manufacturing.OverheadRates.Create" : "Manufacturing.OverheadRates.Edit");
  const ro = !allowed;
  const [draft, setDraft] = useState<OverheadRateDraft>(() => (original ? structuredClone(original) : emptyOverheadRate(state.reference!.organization.id)));
  const [submitted, setSubmitted] = useState(false);
  const [simProduct, setSimProduct] = useState<string | null>(original?.scope === "product" ? original.scopeRefId : "itm-oj250");
  const [simCenter, setSimCenter] = useState<string | null>(original?.scope === "work_center" ? original.scopeRefId : "wc-filling");
  const draftId = original?.id ?? "__draft__";
  const simRates = useMemo(
    () => [...state.overheadRates.filter((r) => r.id !== draftId), { ...draft, id: draftId, code: draft.code || "—", name: draft.name || L.new, createdAt: "", createdBy: "", updatedAt: "" } as OverheadRate],
    [state.overheadRates, draft, draftId],
  );

  const usageCount = useMemo(() => (original ? overheadRateUsages(state, original.id).length : 0), [state, original]);
  const ctx = { others: state.overheadRates, reference: state.reference!, workCenters: state.workCenters, original, usageCount };
  const all = validateOverheadRate(draft, ctx);
  // OH-2 is checked live; the rest after the first save attempt.
  const errors = submitted ? all : all.basis === OH_MSG.duplicateActive ? { basis: all.basis } : {};
  const set = <K extends keyof OverheadRateDraft>(k: K, v: OverheadRateDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const onSave = () => {
    setSubmitted(true);
    if (Object.keys(validateOverheadRate(draft, ctx)).length) {
      toast.error(L.fixErrors);
      return;
    }
    const id = save(draft);
    toast.success(isNew ? L.created : L.saved);
    router.push(`/manufacturing/overhead-rates/${id}`);
  };

  const scopeRef = () => {
    const p = { value: draft.scopeRefId, onChange: (v: string | null) => set("scopeRefId", v), disabled: ro, invalid: !!errors.scopeRefId };
    if (draft.scope === "work_center") return <WorkCenterSelect {...p} />;
    if (draft.scope === "product") return <ItemSelect {...p} filter={(i) => i.category === "finished" || i.category === "semi"} />;
    return <SearchableSelect {...p} options={(state.reference?.itemGroups ?? []).map((g) => ({ value: g.id, label: g.name }))} />;
  };

  return (
    <DocumentLayout
      title={isNew ? L.new : draft.name || original?.name}
      crumbs={isNew ? [{ label: L.new }] : [{ label: original!.code, href: `/manufacturing/overhead-rates/${original!.id}` }, { label: labels.common.edit }]}
      closeHref={original ? `/manufacturing/overhead-rates/${original.id}` : "/manufacturing/overhead-rates"}
      primary={{ key: "save", label: labels.common.save, icon: Save, onClick: onSave, disabledReason: ro ? labels.common.notAllowed : null }}
      banner={ro ? <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{labels.common.notAllowed}</div> : undefined}
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.code} required error={errors.code} htmlFor="oh-code">
              <Input id="oh-code" dir="ltr" className="text-end font-mono" maxLength={50} value={draft.code} disabled={ro} aria-invalid={!!errors.code || undefined} onChange={(e) => set("code", e.target.value)} />
            </FormField>
            <FormField label={F.name} required error={errors.name} htmlFor="oh-name">
              <Input id="oh-name" maxLength={200} value={draft.name} disabled={ro} aria-invalid={!!errors.name || undefined} onChange={(e) => set("name", e.target.value)} />
            </FormField>
            <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
            <FormField label={F.isActive}>
              <div className="flex h-8 items-center gap-2">
                <Switch checked={draft.isActive} onCheckedChange={(v) => set("isActive", v)} disabled={ro} />
                <span className="text-sm">{draft.isActive ? labels.common.active : labels.common.inactive}</span>
              </div>
            </FormField>
            <FormField label={F.basis} required error={errors.basis}>
              <SearchableSelect value={draft.basis} onChange={(v) => v && set("basis", v as OverheadBasis)} options={options(L.bases)} disabled={ro} invalid={!!errors.basis} />
            </FormField>
            <FormField label={F.rate} required error={errors.rate} hint={isPercentBasis(draft.basis) ? "% — بلا حد أعلى" : L.rateUnit[draft.basis]}>
              <NumberInput value={draft.rate} onChange={(v) => set("rate", v as number)} decimals={4} suffix={isPercentBasis(draft.basis) ? "%" : undefined} disabled={ro} invalid={!!errors.rate} />
            </FormField>
            <FormField label={F.scope} required>
              <SearchableSelect value={draft.scope} onChange={(v) => v && setDraft((d) => ({ ...d, scope: v as OverheadScope, scopeRefId: null }))} options={options(L.scopes)} disabled={ro} />
            </FormField>
            {draft.scope !== "all" ? (
              <FormField label={L.scopeRefLabel[draft.scope]} required error={errors.scopeRefId}>
                {scopeRef()}
              </FormField>
            ) : (
              <div />
            )}
            <FormField label={F.absorptionAccount} required error={errors.absorptionAccount}>
              <AccountSelect value={draft.absorptionAccount || null} onChange={(v) => set("absorptionAccount", v ?? "")} types={["expense"]} disabled={ro} invalid={!!errors.absorptionAccount} />
            </FormField>
            <FormField label={F.costCenterId} error={errors.costCenterId}>
              <CostCenterSelect value={draft.costCenterId} onChange={(v) => set("costCenterId", v)} clearable disabled={ro} />
            </FormField>
          </FieldGrid>
          <FormField label={F.description}>
            <Textarea value={draft.description} onChange={(e) => set("description", e.target.value)} disabled={ro} rows={2} />
          </FormField>
          <p className="text-xs text-muted-foreground">{L.priorityNote}</p>
        </div>
      }
      tabs={[
        {
          key: "simulator",
          label: L.tabs.simulator,
          content: (
            <OverheadSimulator productId={simProduct} workCenterId={simCenter} onProduct={setSimProduct} onWorkCenter={setSimCenter} highlightId={draftId} rates={simRates} />
          ),
        },
      ]}
    />
  );
}
