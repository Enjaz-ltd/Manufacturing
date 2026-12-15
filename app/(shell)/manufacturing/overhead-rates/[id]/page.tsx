"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FlaskConical, History, Info, Pencil, Power, PowerOff, Receipt, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { FieldGrid, ReadField } from "@/components/common/form-field";
import { ConfirmDialog } from "@/components/common/modal";
import { SimpleTable, TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { OverheadSimulator, RateValue, ScopeLabel } from "@/components/manufacturing/overhead-parts";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { ActiveBadge } from "@/components/manufacturing/work-center-badges";
import { auditFor } from "@/lib/audit";
import { canDeleteOverheadRate, OH_MSG } from "@/lib/engine/overhead";
import { formatDateTime } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { overheadRateUsages } from "@/lib/store/usage";

const L = labels.overheadRates;
const F = L.fields;

export default function OverheadRateDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const state = useData();
  const rate = state.overheadRates.find((r) => r.id === id);
  const lk = useLookups();
  const entries = useMemo(() => auditFor(state.audit, "overheadRate", id), [state.audit, id]);
  const usages = useMemo(() => overheadRateUsages(state, id), [state, id]);
  const [confirm, setConfirm] = useState<null | "delete" | "deactivate">(null);
  const [simProduct, setSimProduct] = useState<string | null>(rate?.scope === "product" ? rate.scopeRefId : null);
  const [simCenter, setSimCenter] = useState<string | null>(rate?.scope === "work_center" ? rate.scopeRefId : null);

  if (state.status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!rate) return <RecordNotFound backHref="/manufacturing/overhead-rates" backLabel={labels.common.backToList} />;

  const del = canDeleteOverheadRate(usages.length);
  const account = lk.accounts.get(rate.absorptionAccount);

  return (
    <DocumentLayout
      title={rate.name}
      crumbs={[{ label: rate.code }]}
      status={<ActiveBadge active={rate.isActive} />}
      subtitle={<span className="font-mono" dir="ltr">{rate.code}</span>}
      summary={[
        { label: F.basis, value: L.bases[rate.basis] },
        { label: F.rate, value: <RateValue basis={rate.basis} rate={rate.rate} /> },
      ]}
      closeHref="/manufacturing/overhead-rates"
      primary={{ key: "edit", label: labels.common.edit, icon: Pencil, perm: "Manufacturing.OverheadRates.Edit", onClick: () => router.push(`/manufacturing/overhead-rates/${rate.id}/edit`) }}
      actions={[
        rate.isActive
          ? { key: "deactivate", label: L.deactivate, icon: PowerOff, perm: "Manufacturing.OverheadRates.Activate", onClick: () => setConfirm("deactivate") }
          : {
              key: "activate",
              label: L.activate,
              icon: Power,
              perm: "Manufacturing.OverheadRates.Activate",
              // OH-2 also applies when re-activating.
              disabledReason: state.overheadRates.some((r) => r.id !== rate.id && r.isActive && r.basis === rate.basis && r.scope === rate.scope && r.scopeRefId === rate.scopeRefId) ? OH_MSG.duplicateActive : null,
              onClick: () => {
                state.setOverheadRateActive(rate.id, true);
                toast.success(L.activated);
              },
            },
        { key: "delete", label: labels.common.delete, icon: Trash2, perm: "Manufacturing.OverheadRates.Delete", destructive: true, separatorBefore: true, disabledReason: del.ok ? null : del.reason, onClick: () => setConfirm("delete") },
      ]}
      banner={!rate.isActive ? <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{L.inactiveBanner}</div> : undefined}
      details={
        <div className="space-y-3">
          <ReadField label={labels.common.createdBy}>{rate.createdBy}</ReadField>
          <ReadField label={labels.common.createdAt}>{formatDateTime(rate.createdAt)}</ReadField>
          <ReadField label={labels.common.updatedAt}>{formatDateTime(rate.updatedAt)}</ReadField>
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
                <ReadField label={F.code}><span className="font-mono" dir="ltr">{rate.code}</span></ReadField>
                <ReadField label={F.name}>{rate.name}</ReadField>
                <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
                <ReadField label={F.isActive}><ActiveBadge active={rate.isActive} /></ReadField>
                <ReadField label={F.basis}>{L.bases[rate.basis]}</ReadField>
                <ReadField label={F.rate}><RateValue basis={rate.basis} rate={rate.rate} /></ReadField>
                <ReadField label={F.scope}><ScopeLabel scope={rate.scope} refId={rate.scopeRefId} /></ReadField>
                <ReadField label={F.absorptionAccount}>
                  <span className="font-mono">{rate.absorptionAccount}</span> {account?.name}
                </ReadField>
                <ReadField label={F.costCenterId}>{rate.costCenterId ? lk.costCenters.get(rate.costCenterId)?.name : "—"}</ReadField>
              </FieldGrid>
              {rate.description && <ReadField label={F.description}>{rate.description}</ReadField>}
              <p className="text-xs text-muted-foreground">{L.priorityNote}</p>
              <p className="text-xs text-muted-foreground">{L.hoursNote}</p>
            </div>
          ),
        },
        {
          key: "applied",
          label: L.tabs.applied,
          icon: Receipt,
          badge: <TabCount n={usages.length} />,
          content: usages.length ? (
            <SimpleTable
              head={[labels.common.type, labels.common.reference]}
              rows={usages.map((u) => [u.kind, u.href ? <Link key="l" href={u.href} className="text-primary hover:underline">{u.label}</Link> : u.label])}
            />
          ) : (
            <EmptyState icon={Receipt} title={L.appliedEmpty} body={null} />
          ),
        },
        {
          key: "simulator",
          label: L.tabs.simulator,
          icon: FlaskConical,
          content: <OverheadSimulator productId={simProduct} workCenterId={simCenter} onProduct={setSimProduct} onWorkCenter={setSimCenter} highlightId={rate.id} />,
        },
        { key: "audit", label: L.tabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      <ConfirmDialog
        open={confirm === "deactivate"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`${L.deactivate}: ${rate.name}؟`}
        description={L.inactiveBanner}
        confirmLabel={L.deactivate}
        onConfirm={() => {
          state.setOverheadRateActive(rate.id, false);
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
          state.deleteOverheadRate(rate.id);
          toast.success(L.deleted);
          router.push("/manufacturing/overhead-rates");
        }}
      />
    </DocumentLayout>
  );
}
