"use client";

import { useRouter } from "next/navigation";
import { FileText, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Attachments } from "@/components/common/attachments";
import { QualityFormSelect, WorkCenterSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { TabCount } from "@/components/common/simple-table";
import { DocumentLayout } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { emptyOperation, OP_MSG, setUsesMachine, validateOperation, type OperationDraft } from "@/lib/engine/operations";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan, useSession } from "@/lib/store/session";
import { operationUsages } from "@/lib/store/usage";
import type { Operation } from "@/lib/types/manufacturing";

const L = labels.operations;
const F = L.fields;

/** Create / edit an operation template (spec-operations §2, §4). */
export function OperationForm({ original }: { original?: Operation }) {
  const router = useRouter();
  const state = useData();
  const save = useData((s) => s.saveOperation);
  const userName = useSession((s) => s.user.name);
  const lk = useLookups();
  const isNew = !original;
  const allowed = useCan(isNew ? "Manufacturing.Operations.Create" : "Manufacturing.Operations.Edit");

  const [draft, setDraft] = useState<OperationDraft>(() => (original ? structuredClone(original) : emptyOperation(state.reference!.organization.id)));
  const [submitted, setSubmitted] = useState(false);

  const usageCount = useMemo(() => (original ? operationUsages(state, original.id).length : 0), [state, original]);
  const ctx = { others: state.operations, workCenters: state.workCenters, reference: state.reference!, original, usageCount };
  const all = validateOperation(draft, ctx);
  // OP-5 is checked live; everything else after the first save attempt.
  const errors = submitted ? all : all.waitMinutes === OP_MSG.needsWait ? { waitMinutes: all.waitMinutes } : {};

  const set = <K extends keyof OperationDraft>(k: K, v: OperationDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const center = draft.defaultWorkCenterId ? state.workCenters.find((w) => w.id === draft.defaultWorkCenterId) : undefined;
  const ro = !allowed;

  const onSave = () => {
    setSubmitted(true);
    if (Object.keys(validateOperation(draft, ctx)).length) {
      toast.error(L.fixErrors);
      return;
    }
    const id = save(draft);
    toast.success(isNew ? L.created : L.saved);
    router.push(`/manufacturing/operations/${id}`);
  };

  return (
    <DocumentLayout
      title={isNew ? L.new : draft.name || original?.name}
      crumbs={isNew ? [{ label: L.new }] : [{ label: original!.code, href: `/manufacturing/operations/${original!.id}` }, { label: labels.common.edit }]}
      subtitle={original && <span className="font-mono" dir="ltr">{original.code}</span>}
      summary={[
        { label: L.short.run, value: `${draft.runMinutes ?? 0} د` },
        { label: L.short.machine, value: draft.usesMachine ? `${draft.machineMinutes ?? 0} د` : "—" },
      ]}
      closeHref={original ? `/manufacturing/operations/${original.id}` : "/manufacturing/operations"}
      primary={{ key: "save", label: labels.common.save, icon: Save, onClick: onSave, disabledReason: ro ? labels.common.notAllowed : null }}
      banner={ro ? <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{labels.common.notAllowed}</div> : undefined}
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.code} required error={errors.code} htmlFor="op-code" hint="حروف وأرقام و - _">
              <Input id="op-code" dir="ltr" className="text-end font-mono" maxLength={50} value={draft.code} disabled={ro} aria-invalid={!!errors.code || undefined} onChange={(e) => set("code", e.target.value)} />
            </FormField>
            <FormField label={F.name} required error={errors.name} htmlFor="op-name">
              <Input id="op-name" maxLength={200} value={draft.name} disabled={ro} aria-invalid={!!errors.name || undefined} onChange={(e) => set("name", e.target.value)} />
            </FormField>
            <FormField label={F.defaultWorkCenterId} error={errors.defaultWorkCenterId}>
              <WorkCenterSelect value={draft.defaultWorkCenterId} onChange={(v) => set("defaultWorkCenterId", v)} disabled={ro} clearable invalid={!!errors.defaultWorkCenterId} />
            </FormField>
            <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
            <FormField label={F.qualityFormId} error={errors.qualityFormId} hint={draft.qualityFormId ? L.qualityRequired : undefined}>
              <QualityFormSelect value={draft.qualityFormId} onChange={(v) => set("qualityFormId", v)} disabled={ro} clearable invalid={!!errors.qualityFormId} />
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
            <h3 className="mb-3 text-sm font-semibold">{L.tabs.times}</h3>
            <FieldGrid>
              <FormField label={F.runMinutes} required error={errors.runMinutes} hint={L.perBase}>
                <NumberInput value={draft.runMinutes} onChange={(v) => set("runMinutes", v as number)} decimals={2} suffix={L.minutes} disabled={ro} invalid={!!errors.runMinutes} />
              </FormField>
              <FormField label={F.workers} error={errors.workers} hint={L.workersBlankHint}>
                <NumberInput
                  value={draft.workers}
                  onChange={(v) => set("workers", v)}
                  decimals={0}
                  disabled={ro}
                  invalid={!!errors.workers}
                  placeholder={L.workersFromCenter(center?.defaultWorkers ?? null)}
                />
              </FormField>
              <FormField label={F.waitMinutes} error={errors.waitMinutes} hint={L.waitNotCosted}>
                <NumberInput value={draft.waitMinutes} onChange={(v) => set("waitMinutes", v as number)} decimals={2} suffix={L.minutes} disabled={ro} invalid={!!errors.waitMinutes} />
              </FormField>
              <div className="flex flex-col gap-1.5">
                <div className="flex h-5 items-center gap-2">
                  <Switch id="op-machine" checked={draft.usesMachine} onCheckedChange={(v) => setDraft((d) => setUsesMachine(d, v))} disabled={ro} size="sm" />
                  <label htmlFor="op-machine" className="text-xs font-medium text-foreground/80">
                    {F.usesMachine}
                  </label>
                </div>
                {draft.usesMachine ? (
                  <FormField label={null} error={errors.machineMinutes}>
                    <NumberInput value={draft.machineMinutes} onChange={(v) => set("machineMinutes", v as number)} decimals={2} suffix={L.minutes} disabled={ro} invalid={!!errors.machineMinutes} />
                  </FormField>
                ) : (
                  <div className="flex h-8 items-center text-xs text-muted-foreground">{L.noMachine}</div>
                )}
              </div>
            </FieldGrid>
          </div>
        </div>
      }
      tabs={[
        {
          key: "instructions",
          label: L.tabs.instructions,
          icon: FileText,
          badge: <TabCount n={draft.attachments.length} />,
          content: (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              <NotesEditor value={draft.instructions} onChange={(v) => set("instructions", v)} readOnly={ro} label={F.instructions} />
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground/80">{F.attachments}</div>
                <Attachments value={draft.attachments} onChange={(v) => set("attachments", v)} readOnly={ro} userName={userName} />
              </div>
            </div>
          ),
        },
      ]}
    />
  );
}
