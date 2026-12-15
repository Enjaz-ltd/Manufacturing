"use client";

import { History, Info, Save, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { AuditTrail } from "@/components/common/timeline";
import { auditFor } from "@/lib/audit";
import { toast } from "sonner";
import { AccountSelect, WarehouseSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField } from "@/components/common/form-field";
import { LoadingSkeleton } from "@/components/common/states";
import { DocumentLayout, Section } from "@/components/documents/document-layout";
import { formatDateTime } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useCan } from "@/lib/store/session";
import type { ManufacturingSettings } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";

const L = labels.mfgSettings;
type VarianceKey = keyof ManufacturingSettings["variance"];
const ACCOUNT_KEYS = ["wipAccount", "laborAbsorptionAccount", "machineAbsorptionAccount", "scrapAccount"] as const;
const VARIANCE_KEYS: VarianceKey[] = ["materialQty", "materialPrice", "substitution", "resourceUsage", "resourcePrice", "overhead", "outputPrice", "other"];

/** ST-1 */
function validateSettings(s: ManufacturingSettings, ref: ReferenceData): Record<string, string> {
  const e: Record<string, string> = {};
  for (const k of ["defaultIssueWarehouseId", "defaultReceiptWarehouseId"] as const) {
    const w = ref.warehouses.find((x) => x.id === s[k]);
    if (!w || !w.isActive) e[k] = L.warehouseInvalid;
  }
  const acc = (n: string) => ref.accounts.some((a) => a.number === n && a.isActive);
  for (const k of ACCOUNT_KEYS) if (!acc(s[k])) e[k] = L.accountInvalid;
  for (const k of VARIANCE_KEYS) if (!acc(s.variance[k])) e[`variance.${k}`] = L.accountInvalid;
  return e;
}

export default function SettingsPage() {
  const settings = useData((s) => s.settings);
  const reference = useData((s) => s.reference);
  if (!settings || !reference) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <SettingsForm key={settings.updatedAt} initial={settings} reference={reference} />;
}

function SettingsForm({ initial, reference }: { initial: ManufacturingSettings; reference: ReferenceData }) {
  const save = useData((s) => s.saveSettings);
  const audit = useData((s) => s.audit);
  const entries = useMemo(() => auditFor(audit, "settings", initial.organizationId), [audit, initial.organizationId]);
  const canView = useCan("Manufacturing.Settings.View");
  const canEdit = useCan("Manufacturing.Settings.Edit");
  const [draft, setDraft] = useState(() => structuredClone(initial));
  const errors = validateSettings(draft, reference);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const ro = !canEdit;
  const F = L.fields;

  if (!canView)
    return (
      <div className="p-4">
        <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{labels.common.notAllowed}</div>
      </div>
    );

  const account = (label: string, value: string, onChange: (v: string) => void, key: string, hint?: string) => (
    <FormField label={label} required error={errors[key]} hint={hint}>
      <AccountSelect value={value} onChange={(v) => onChange(v ?? "")} disabled={ro} invalid={!!errors[key]} />
    </FormField>
  );

  return (
    <DocumentLayout
      title={L.title}
      subtitle={L.lastUpdate(initial.updatedBy, formatDateTime(initial.updatedAt))}
      primary={{
        key: "save",
        label: labels.common.save,
        icon: Save,
        disabledReason: ro ? labels.common.notAllowed : !dirty ? labels.common.noChanges : Object.keys(errors).length ? Object.values(errors)[0] : null,
        onClick: () => {
          save(draft);
          toast.success(L.saved);
        },
      }}
      actions={[{ key: "undo", label: labels.common.discardChanges, icon: Undo2, disabledReason: dirty ? null : labels.common.noChanges, onClick: () => setDraft(structuredClone(initial)) }]}
      banner={ro ? <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">{labels.common.readOnlyView}</div> : undefined}
    >
      <div className="space-y-4 p-4">
        <Section title={L.warehouses}>
          <FieldGrid cols={2}>
            <FormField label={F.defaultIssueWarehouseId} required error={errors.defaultIssueWarehouseId} hint={L.hints.issue}>
              <WarehouseSelect value={draft.defaultIssueWarehouseId} onChange={(v) => setDraft((d) => ({ ...d, defaultIssueWarehouseId: v ?? "" }))} disabled={ro} />
            </FormField>
            <FormField label={F.defaultReceiptWarehouseId} required error={errors.defaultReceiptWarehouseId} hint={L.hints.receipt}>
              <WarehouseSelect value={draft.defaultReceiptWarehouseId} onChange={(v) => setDraft((d) => ({ ...d, defaultReceiptWarehouseId: v ?? "" }))} disabled={ro} />
            </FormField>
          </FieldGrid>
        </Section>
        <Section title={L.accounts}>
          <FieldGrid cols={2}>
            {ACCOUNT_KEYS.map((k) => (
              <div key={k}>{account(F[k], draft[k], (v) => setDraft((d) => ({ ...d, [k]: v })), k)}</div>
            ))}
          </FieldGrid>
        </Section>
        <Section title={L.variances} action={<span className="text-xs text-muted-foreground">{L.hints.sameAccount}</span>}>
          <FieldGrid cols={2}>
            {VARIANCE_KEYS.map((k) => (
              <div key={k}>{account(F[`variance.${k}`], draft.variance[k], (v) => setDraft((d) => ({ ...d, variance: { ...d.variance, [k]: v } })), `variance.${k}`)}</div>
            ))}
          </FieldGrid>
        </Section>
        <Section title={labels.overheadRates.tabs.audit} icon={History}>
          <AuditTrail entries={entries} />
        </Section>
        <Section title={L.notInSettings} icon={Info} className="bg-surface/60">
          <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
            {L.notInSettingsItems.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Section>
      </div>
    </DocumentLayout>
  );
}
