"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Clock4, FileText, History, Info, Network, Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Attachments } from "@/components/common/attachments";
import { FieldGrid, ReadField } from "@/components/common/form-field";
import { ConfirmDialog } from "@/components/common/modal";
import { SimpleTable, TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout, Section } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { Minutes, WorkersCell } from "@/components/manufacturing/operation-format";
import { ActiveBadge } from "@/components/manufacturing/work-center-badges";
import { auditFor } from "@/lib/audit";
import { canDeleteOperation } from "@/lib/engine/operations";
import { formatDateTime } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { operationUsages } from "@/lib/store/usage";

const L = labels.operations;
const F = L.fields;

export default function OperationDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const state = useData();
  const { status, audit, setOperationActive, deleteOperation } = state;
  const op = state.operations.find((o) => o.id === id);
  const usages = useMemo(() => operationUsages(state, id), [state, id]);
  const entries = useMemo(() => auditFor(audit, "operation", id), [audit, id]);
  const lk = useLookups();
  const [confirm, setConfirm] = useState<null | "delete" | "deactivate">(null);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!op) return <RecordNotFound backHref="/manufacturing/operations" backLabel={labels.common.backToList} />;

  const wc = op.defaultWorkCenterId ? state.workCenters.find((w) => w.id === op.defaultWorkCenterId) : undefined;
  const form = op.qualityFormId ? lk.qualityForms.get(op.qualityFormId) : undefined;
  const del = canDeleteOperation(usages.length);

  return (
    <DocumentLayout
      title={op.name}
      crumbs={[{ label: op.code }]}
      status={<ActiveBadge active={op.isActive} />}
      subtitle={<span className="font-mono" dir="ltr">{op.code}</span>}
      summary={[
        { label: L.short.run, value: `${op.runMinutes} د` },
        { label: L.short.machine, value: op.usesMachine ? `${op.machineMinutes} د` : "—" },
      ]}
      closeHref="/manufacturing/operations"
      primary={{ key: "edit", label: labels.common.edit, icon: Pencil, perm: "Manufacturing.Operations.Edit", onClick: () => router.push(`/manufacturing/operations/${op.id}/edit`) }}
      actions={[
        op.isActive
          ? { key: "deactivate", label: L.deactivate, icon: PowerOff, perm: "Manufacturing.Operations.Activate", onClick: () => setConfirm("deactivate") }
          : {
              key: "activate",
              label: L.activate,
              icon: Power,
              perm: "Manufacturing.Operations.Activate",
              onClick: () => {
                setOperationActive(op.id, true);
                toast.success(L.activated);
              },
            },
        {
          key: "delete",
          label: labels.common.delete,
          icon: Trash2,
          perm: "Manufacturing.Operations.Delete",
          destructive: true,
          separatorBefore: true,
          disabledReason: del.ok ? null : del.reason,
          onClick: () => setConfirm("delete"),
        },
      ]}
      banner={!op.isActive ? <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{L.inactiveBanner}</div> : undefined}
      details={
        <div className="space-y-3">
          <ReadField label={labels.common.createdBy}>{op.createdBy}</ReadField>
          <ReadField label={labels.common.createdAt}>{formatDateTime(op.createdAt)}</ReadField>
          <ReadField label={labels.common.updatedAt}>{formatDateTime(op.updatedAt)}</ReadField>
        </div>
      }
      tabs={[
        {
          key: "general",
          label: L.tabs.general,
          icon: Info,
          content: (
            <div className="space-y-3 p-4">
              <FieldGrid>
                <ReadField label={F.code}><span className="font-mono" dir="ltr">{op.code}</span></ReadField>
                <ReadField label={F.name}>{op.name}</ReadField>
                <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
                <ReadField label={F.isActive}><ActiveBadge active={op.isActive} /></ReadField>
                <ReadField label={F.defaultWorkCenterId}>
                  {wc ? (
                    <Link href={`/manufacturing/work-centers/${wc.id}`} className="text-primary hover:underline">
                      {wc.name}
                    </Link>
                  ) : (
                    L.noCenter
                  )}
                </ReadField>
                <ReadField label={F.qualityFormId}>{form ? `${form.name} (${form.code})` : L.noForm}</ReadField>
              </FieldGrid>
              <p className="text-xs text-muted-foreground">{L.templateNote}</p>
              {form && <p className="text-xs text-info">{L.qualityRequired}</p>}
            </div>
          ),
        },
        {
          key: "times",
          label: L.tabs.times,
          icon: Clock4,
          content: (
            <div className="space-y-4 p-4">
              <FieldGrid>
                <ReadField label={`${F.runMinutes} (${L.perBase})`}><Minutes value={op.runMinutes} /></ReadField>
                <ReadField label={F.workers}><WorkersCell op={op} centerWorkers={wc?.defaultWorkers ?? null} /></ReadField>
                <ReadField label={F.machineMinutes}>{op.usesMachine ? <Minutes value={op.machineMinutes} /> : L.noMachine}</ReadField>
                <ReadField label={`${F.waitMinutes} (${L.waitNotCosted})`}><Minutes value={op.waitMinutes} muted /></ReadField>
              </FieldGrid>
              {wc && (
                <p className="text-xs text-muted-foreground">
                  {labels.workCenters.fields.setupMinutes} / {labels.workCenters.fields.cleanupMinutes} ({wc.name}): {wc.setupMinutes} / {wc.cleanupMinutes} {L.minutes}
                </p>
              )}
              <Section title={L.timeRulesTitle} icon={Clock4} className="bg-surface/60">
                <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
                  {L.timeRules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </Section>
            </div>
          ),
        },
        {
          key: "instructions",
          label: L.tabs.instructions,
          icon: FileText,
          badge: <TabCount n={op.attachments.length} />,
          content: (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              {op.instructions ? <NotesEditor value={op.instructions} readOnly label={F.instructions} /> : <EmptyState icon={FileText} title={L.noInstructions} body={null} />}
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground/80">{F.attachments}</div>
                <Attachments value={op.attachments} readOnly />
              </div>
            </div>
          ),
        },
        {
          key: "whereUsed",
          label: L.tabs.whereUsed,
          icon: Network,
          badge: <TabCount n={usages.length} />,
          content: usages.length ? (
            <SimpleTable
              head={[labels.common.type, labels.common.reference]}
              rows={usages.map((u) => [u.kind, u.href ? <Link key="l" href={u.href} className="text-primary hover:underline">{u.label}</Link> : u.label])}
            />
          ) : (
            <EmptyState icon={Network} title={L.whereUsedEmpty} body={null} />
          ),
        },
        {
          key: "audit",
          label: L.tabs.audit,
          icon: History,
          badge: <TabCount n={entries.length} />,
          content: (
            <div className="p-4">
              <AuditTrail entries={entries} />
            </div>
          ),
        },
      ]}
    >
      <ConfirmDialog
        open={confirm === "deactivate"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`${L.deactivate}: ${op.name}؟`}
        description={L.inactiveBanner}
        confirmLabel={L.deactivate}
        onConfirm={() => {
          setOperationActive(op.id, false);
          toast.success(L.deactivated);
        }}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={L.deleteTitle}
        description={L.deleteBody}
        confirmLabel={labels.common.delete}
        destructive
        onConfirm={() => {
          deleteOperation(op.id);
          toast.success(L.deleted);
          router.push("/manufacturing/operations");
        }}
      />
    </DocumentLayout>
  );
}
