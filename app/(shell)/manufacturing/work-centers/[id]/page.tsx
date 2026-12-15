"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CircleDollarSign, ClipboardList, Cog, History, Info, Network, Pencil, Power, PowerOff, Trash2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/modal";
import { FieldGrid, ReadField } from "@/components/common/form-field";
import { SimpleTable, TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { ActiveBadge, WorkCenterTypeLabel } from "@/components/manufacturing/work-center-badges";
import { auditFor } from "@/lib/audit";
import { canDeleteWorkCenter } from "@/lib/engine/work-centers";
import { formatAmount, formatDateTime, formatInt } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan } from "@/lib/store/session";
import { workCenterUsages } from "@/lib/store/usage";

const L = labels.workCenters;
const F = L.fields;

export default function WorkCenterDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const status = useData((s) => s.status);
  const wc = useData((s) => s.workCenters.find((w) => w.id === id));
  const audit = useData((s) => s.audit);
  const state = useData();
  const usages = useMemo(() => workCenterUsages(state, id), [state, id]);
  const lk = useLookups();
  // Edit opens for Edit, or for EditRates alone (accountant edits the two rate fields only).
  const canEdit = useCan("Manufacturing.WorkCenters.Edit");
  const canEditRates = useCan("Manufacturing.WorkCenters.EditRates");
  const canOpenEdit = canEdit || canEditRates;
  const entries = useMemo(() => auditFor(audit, "workCenter", id), [audit, id]);
  const setActive = useData((s) => s.setWorkCenterActive);
  const remove = useData((s) => s.deleteWorkCenter);
  const [confirm, setConfirm] = useState<null | "delete" | "deactivate">(null);

  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!wc) return <RecordNotFound backHref="/manufacturing/work-centers" backLabel={labels.common.backToList} />;

  const zone = wc.zoneId ? lk.zones.get(wc.zoneId) : undefined;
  const cc = lk.costCenters.get(wc.costCenterId);
  const del = canDeleteWorkCenter(usages);

  return (
    <DocumentLayout
      title={wc.name}
      crumbs={[{ label: wc.code }]}
      status={<ActiveBadge active={wc.isActive} />}
      subtitle={<span className="font-mono" dir="ltr">{wc.code}</span>}
      summary={[
        { label: F.laborRatePerHour, value: formatAmount(wc.laborRatePerHour), unit: labels.app.currency },
        { label: F.machineRatePerHour, value: formatAmount(wc.machineRatePerHour), unit: labels.app.currency },
      ]}
      closeHref="/manufacturing/work-centers"
      primary={{
        key: "edit",
        label: labels.common.edit,
        icon: Pencil,
        perm: canOpenEdit ? undefined : "Manufacturing.WorkCenters.Edit",
        onClick: () => router.push(`/manufacturing/work-centers/${wc.id}/edit`),
      }}
      actions={[
        wc.isActive
          ? { key: "deactivate", label: L.deactivate, icon: PowerOff, perm: "Manufacturing.WorkCenters.Activate", onClick: () => setConfirm("deactivate") }
          : {
              key: "activate",
              label: L.activate,
              icon: Power,
              perm: "Manufacturing.WorkCenters.Activate",
              onClick: () => {
                setActive(wc.id, true);
                toast.success(L.activated);
              },
            },
        {
          key: "delete",
          label: labels.common.delete,
          icon: Trash2,
          perm: "Manufacturing.WorkCenters.Delete",
          destructive: true,
          separatorBefore: true,
          disabledReason: del.ok ? null : del.reason,
          onClick: () => setConfirm("delete"),
        },
      ]}
      banner={
        !wc.isActive ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{L.inactiveBanner}</div>
        ) : undefined
      }
      details={
        <div className="space-y-3">
          <ReadField label={labels.common.createdBy}>{wc.createdBy}</ReadField>
          <ReadField label={labels.common.createdAt}>{formatDateTime(wc.createdAt)}</ReadField>
          <ReadField label={labels.common.updatedAt}>{formatDateTime(wc.updatedAt)}</ReadField>
        </div>
      }
      tabs={[
        {
          key: "general",
          label: L.tabs.general,
          icon: Info,
          content: (
            <div className="p-4">
              <FieldGrid>
                <ReadField label={F.code}><span className="font-mono" dir="ltr">{wc.code}</span></ReadField>
                <ReadField label={F.name}>{wc.name}</ReadField>
                <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
                <ReadField label={F.type}><WorkCenterTypeLabel type={wc.type} /></ReadField>
                <ReadField label={F.zoneId}>{zone?.name ?? "—"}</ReadField>
                <ReadField label={F.responsibleUserId}>{wc.responsibleUserId ? lk.users.get(wc.responsibleUserId)?.name : "—"}</ReadField>
                <ReadField label={F.isActive}><ActiveBadge active={wc.isActive} /></ReadField>
                <ReadField label={labels.common.createdAt}>{formatDateTime(wc.createdAt)}</ReadField>
                <ReadField label={F.notes} className="md:col-span-2 xl:col-span-4">{wc.notes || "—"}</ReadField>
              </FieldGrid>
            </div>
          ),
        },
        {
          key: "cost",
          label: L.tabs.costTime,
          icon: CircleDollarSign,
          content: (
            <div className="space-y-3 p-4">
              <FieldGrid cols={3}>
                <ReadField label={F.costCenterId}>{cc ? `${cc.name} (${cc.code})` : "—"}</ReadField>
                <ReadField label={F.defaultWorkers}>{formatInt(wc.defaultWorkers)}</ReadField>
                <ReadField label={`${F.setupMinutes} / ${F.cleanupMinutes}`}>
                  {wc.setupMinutes} / {wc.cleanupMinutes} {L.minutes}
                </ReadField>
                <ReadField label={F.laborRatePerHour}>
                  <span className="tabular-nums">{formatAmount(wc.laborRatePerHour)}</span> {labels.app.currency} {L.perHour}
                </ReadField>
                <ReadField label={F.machineRatePerHour}>
                  <span className="tabular-nums">{formatAmount(wc.machineRatePerHour)}</span> {labels.app.currency} {L.perHour}
                </ReadField>
              </FieldGrid>
              <p className="text-xs text-muted-foreground">{L.rateChangeNote}</p>
            </div>
          ),
        },
        {
          key: "equipment",
          label: L.tabs.equipment,
          icon: Cog,
          badge: <TabCount n={wc.equipment.length} />,
          content: wc.equipment.length ? (
            <SimpleTable
              head={["#", L.assetCode, L.asset]}
              rows={wc.equipment.map((e, i) => {
                const a = lk.fixedAssets.get(e.assetId);
                return [i + 1, <span key="c" className="font-mono text-xs" dir="ltr">{a?.code}</span>, a?.name ?? e.assetId];
              })}
            />
          ) : (
            <EmptyState icon={Cog} title={L.noEquipment} body={null} />
          ),
        },
        {
          key: "employees",
          label: L.tabs.employees,
          icon: Users,
          badge: <TabCount n={wc.allowedEmployees.length} />,
          content: wc.allowedEmployees.length ? (
            <SimpleTable
              head={["#", labels.common.code, L.employee, L.jobTitle]}
              rows={wc.allowedEmployees.map((e, i) => {
                const emp = lk.employees.get(e.employeeId);
                return [i + 1, <span key="c" className="font-mono text-xs" dir="ltr">{emp?.code}</span>, emp?.name ?? e.employeeId, emp?.jobTitle ?? "—"];
              })}
            />
          ) : (
            <EmptyState icon={Users} title={L.allEmployeesAllowed} body={null} />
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
          key: "workOrders",
          label: L.tabs.workOrders,
          icon: ClipboardList,
          content: <EmptyState icon={ClipboardList} title={L.workOrdersEmpty} body={null} />,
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
        title={`${L.deactivate}: ${wc.name}؟`}
        description={L.inactiveBanner}
        confirmLabel={L.deactivate}
        onConfirm={() => {
          setActive(wc.id, false);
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
          remove(wc.id);
          toast.success(L.deleted);
          router.push("/manufacturing/work-centers");
        }}
      />
    </DocumentLayout>
  );
}

