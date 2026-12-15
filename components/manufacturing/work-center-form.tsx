"use client";

import { useRouter } from "next/navigation";
import { Cog, Lock, Save, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CostCenterSelect, EmployeeSelect, FixedAssetSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { SearchableSelect } from "@/components/common/searchable-select";
import { TabCount } from "@/components/common/simple-table";
import { DocumentLayout } from "@/components/documents/document-layout";
import { LinesGrid } from "@/components/documents/lines-grid";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { emptyWorkCenter, hasErrors, validateWorkCenter, type WorkCenterDraft, type WorkCenterErrors } from "@/lib/engine/work-centers";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { MOCK_USERS, useCan } from "@/lib/store/session";
import { workCenterUsages } from "@/lib/store/usage";
import type { WorkCenter, WorkCenterType } from "@/lib/types/manufacturing";

const L = labels.workCenters;
const F = L.fields;

/** Create / edit form (spec-work-centers §2, §4). `original` = edit mode. */
export function WorkCenterForm({ original }: { original?: WorkCenter }) {
  const router = useRouter();
  const state = useData();
  const save = useData((s) => s.saveWorkCenter);
  const lk = useLookups();
  const canCreate = useCan("Manufacturing.WorkCenters.Create");
  const canEdit = useCan("Manufacturing.WorkCenters.Edit");
  const canEditRates = useCan("Manufacturing.WorkCenters.EditRates");

  const [draft, setDraft] = useState<WorkCenterDraft>(() => (original ? structuredClone(original) : emptyWorkCenter(state.reference!.organization.id)));
  const [submitted, setSubmitted] = useState(false);

  const isNew = !original;
  const fullAccess = isNew ? canCreate : canEdit;
  const ratesOnly = !isNew && !canEdit && canEditRates;
  const locked = !fullAccess && !ratesOnly;
  const ro = !fullAccess; // non-rate fields read-only

  const usageCount = useMemo(() => (original ? workCenterUsages(state, original.id).length : 0), [state, original]);
  const errors: WorkCenterErrors = useMemo(
    () => (submitted ? validateWorkCenter(draft, { others: state.workCenters, reference: state.reference!, original, usageCount }) : {}),
    [submitted, draft, state.workCenters, state.reference, original, usageCount],
  );

  const set = <K extends keyof WorkCenterDraft>(k: K, v: WorkCenterDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const onSave = () => {
    setSubmitted(true);
    const e = validateWorkCenter(draft, { others: state.workCenters, reference: state.reference!, original, usageCount });
    if (hasErrors(e)) {
      toast.error(L.fixErrors);
      return;
    }
    // Rates-only users can never change anything else, whatever the draft holds.
    const toSave: WorkCenterDraft = ratesOnly
      ? { ...original!, laborRatePerHour: draft.laborRatePerHour, machineRatePerHour: draft.machineRatePerHour }
      : draft;
    const id = save(toSave);
    toast.success(isNew ? L.created : L.saved);
    router.push(`/manufacturing/work-centers/${id}`);
  };

  const zoneOptions = (state.reference?.zones ?? []).map((z) => ({ value: z.id, label: z.name + (z.isActive ? "" : " (غير نشط)"), disabled: !z.isActive }));
  const userOptions = Object.values(MOCK_USERS).map((u) => ({ value: u.id, label: u.name, description: labels.roles[u.role] }));
  const typeOptions = (Object.keys(L.types) as WorkCenterType[]).map((t) => ({ value: t, label: L.types[t] }));

  return (
    <DocumentLayout
      title={isNew ? L.new : draft.name || original?.name}
      crumbs={isNew ? [{ label: L.new }] : [{ label: original!.code, href: `/manufacturing/work-centers/${original!.id}` }, { label: labels.common.edit }]}
      subtitle={original && <span className="font-mono" dir="ltr">{original.code}</span>}
      summary={[
        { label: F.laborRatePerHour, value: formatAmount(draft.laborRatePerHour ?? 0), unit: labels.app.currency },
        { label: F.machineRatePerHour, value: formatAmount(draft.machineRatePerHour ?? 0), unit: labels.app.currency },
      ]}
      closeHref={original ? `/manufacturing/work-centers/${original.id}` : "/manufacturing/work-centers"}
      primary={{
        key: "save",
        label: labels.common.save,
        icon: Save,
        onClick: onSave,
        disabledReason: locked ? labels.common.notAllowed : null,
      }}
      banner={
        ratesOnly ? (
          <div className="flex items-center gap-2 rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">
            <Lock className="size-4" />
            {L.ratesOnly} — {L.rateChangeNote}
          </div>
        ) : locked ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{labels.common.notAllowed}</div>
        ) : undefined
      }
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.code} required error={errors.code} htmlFor="wc-code" hint="حروف وأرقام و - _">
              <Input id="wc-code" dir="ltr" className="text-end font-mono" maxLength={50} value={draft.code} disabled={ro} aria-invalid={!!errors.code || undefined} onChange={(e) => set("code", e.target.value)} />
            </FormField>
            <FormField label={F.name} required error={errors.name} htmlFor="wc-name">
              <Input id="wc-name" maxLength={200} value={draft.name} disabled={ro} aria-invalid={!!errors.name || undefined} onChange={(e) => set("name", e.target.value)} />
            </FormField>
            <FormField label={F.type} required>
              <SearchableSelect value={draft.type} onChange={(v) => v && set("type", v as WorkCenterType)} options={typeOptions} disabled={ro} />
            </FormField>
            <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>

            <FormField label={F.costCenterId} required error={errors.costCenterId}>
              <CostCenterSelect value={draft.costCenterId || null} onChange={(v) => set("costCenterId", v ?? "")} disabled={ro} invalid={!!errors.costCenterId} />
            </FormField>
            <FormField label={F.zoneId} error={errors.zoneId}>
              <SearchableSelect value={draft.zoneId} onChange={(v) => set("zoneId", v)} options={zoneOptions} disabled={ro} clearable />
            </FormField>
            <FormField label={F.responsibleUserId}>
              <SearchableSelect value={draft.responsibleUserId} onChange={(v) => set("responsibleUserId", v)} options={userOptions} disabled={ro} clearable />
            </FormField>
            {isNew ? (
              <FormField label={F.isActive}>
                <div className="flex h-8 items-center gap-2">
                  <Switch checked={draft.isActive} onCheckedChange={(v) => set("isActive", v)} disabled={ro} />
                  <span className="text-sm">{draft.isActive ? labels.common.active : labels.common.inactive}</span>
                </div>
              </FormField>
            ) : (
              <ReadField label={F.isActive}>{draft.isActive ? labels.common.active : labels.common.inactive}</ReadField>
            )}
          </FieldGrid>

          <div className="border-t pt-4">
            <h3 className="mb-3 text-sm font-semibold">{L.tabs.costTime}</h3>
            <FieldGrid cols={5}>
              <FormField label={F.defaultWorkers} required error={errors.defaultWorkers}>
                <NumberInput value={draft.defaultWorkers} onChange={(v) => set("defaultWorkers", v as number)} decimals={0} disabled={ro} invalid={!!errors.defaultWorkers} />
              </FormField>
              <FormField label={F.setupMinutes} required error={errors.setupMinutes}>
                <NumberInput value={draft.setupMinutes} onChange={(v) => set("setupMinutes", v as number)} decimals={2} suffix={L.minutes} disabled={ro} invalid={!!errors.setupMinutes} />
              </FormField>
              <FormField label={F.cleanupMinutes} required error={errors.cleanupMinutes}>
                <NumberInput value={draft.cleanupMinutes} onChange={(v) => set("cleanupMinutes", v as number)} decimals={2} suffix={L.minutes} disabled={ro} invalid={!!errors.cleanupMinutes} />
              </FormField>
              <FormField label={F.laborRatePerHour} required error={errors.laborRatePerHour}>
                <NumberInput value={draft.laborRatePerHour} onChange={(v) => set("laborRatePerHour", v as number)} decimals={2} suffix={labels.app.currency} disabled={locked} invalid={!!errors.laborRatePerHour} />
              </FormField>
              <FormField label={F.machineRatePerHour} required error={errors.machineRatePerHour}>
                <NumberInput value={draft.machineRatePerHour} onChange={(v) => set("machineRatePerHour", v as number)} decimals={2} suffix={labels.app.currency} disabled={locked} invalid={!!errors.machineRatePerHour} />
              </FormField>
            </FieldGrid>
          </div>

          <FormField label={F.notes}>
            <Textarea rows={2} value={draft.notes} disabled={ro} onChange={(e) => set("notes", e.target.value)} />
          </FormField>
        </div>
      }
      tabs={[
        {
          key: "equipment",
          label: L.tabs.equipment,
          icon: Cog,
          badge: <TabCount n={draft.equipment.length} />,
          content: (
            <LinesGrid
              rows={draft.equipment}
              readOnly={ro}
              onChange={(rows) => set("equipment", rows)}
              onAdd={() => set("equipment", [...draft.equipment, { assetId: "" }])}
              getRowId={(_, i) => String(i)}
              empty={<p className="px-4 py-6 text-center text-xs text-muted-foreground">{L.noEquipment}</p>}
              columns={[
                {
                  id: "asset",
                  header: L.asset,
                  required: true,
                  hideable: false,
                  cell: (r) => lk.fixedAssets.get(r.assetId)?.name ?? "—",
                  edit: (r, i, u) => (
                    <div className="min-w-64 space-y-1">
                      <FixedAssetSelect value={r.assetId || null} onChange={(v) => u({ assetId: v ?? "" })} invalid={!!errors.equipmentRows?.[i]} />
                      {errors.equipmentRows?.[i] && <p className="text-[11px] text-danger">{errors.equipmentRows[i]}</p>}
                    </div>
                  ),
                },
                { id: "code", header: L.assetCode, cell: (r) => <span className="font-mono text-xs" dir="ltr">{lk.fixedAssets.get(r.assetId)?.code ?? "—"}</span> },
              ]}
            />
          ),
        },
        {
          key: "employees",
          label: L.tabs.employees,
          icon: Users,
          badge: <TabCount n={draft.allowedEmployees.length} />,
          content: (
            <div>
              {draft.allowedEmployees.length === 0 && <p className="border-b bg-surface/60 px-4 py-2 text-xs text-muted-foreground">{L.allEmployeesAllowed}</p>}
              <LinesGrid
                rows={draft.allowedEmployees}
                readOnly={ro}
                onChange={(rows) => set("allowedEmployees", rows)}
                onAdd={() => set("allowedEmployees", [...draft.allowedEmployees, { employeeId: "" }])}
                getRowId={(_, i) => String(i)}
                columns={[
                  {
                    id: "employee",
                    header: L.employee,
                    required: true,
                    hideable: false,
                    cell: (r) => lk.employees.get(r.employeeId)?.name ?? "—",
                    edit: (r, i, u) => (
                      <div className="min-w-64 space-y-1">
                        <EmployeeSelect value={r.employeeId || null} onChange={(v) => u({ employeeId: v ?? "" })} invalid={!!errors.employeeRows?.[i]} />
                        {errors.employeeRows?.[i] && <p className="text-[11px] text-danger">{errors.employeeRows[i]}</p>}
                      </div>
                    ),
                  },
                  { id: "code", header: labels.common.code, cell: (r) => <span className="font-mono text-xs" dir="ltr">{lk.employees.get(r.employeeId)?.code ?? "—"}</span> },
                  { id: "job", header: L.jobTitle, cell: (r) => lk.employees.get(r.employeeId)?.jobTitle ?? "—" },
                ]}
              />
            </div>
          ),
        },
      ]}
    />
  );
}
