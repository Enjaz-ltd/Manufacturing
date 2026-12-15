"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Boxes, Calculator, FileText, GitBranch, History, Layers, ListOrdered, Network, Recycle, SlidersHorizontal } from "lucide-react";
import { useMemo } from "react";
import { Attachments } from "@/components/common/attachments";
import { ReadField } from "@/components/common/form-field";
import { SimpleTable, TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import { BomStatusBadge, BomTypeLabel, DefaultBadge } from "@/components/manufacturing/bom-badges";
import {
  BomByProductsTable,
  BomComponentsTable,
  BomCostTab,
  BomOperationsTable,
  BomRules,
  BomTreeTab,
  BomVersionsTable,
} from "@/components/manufacturing/bom-tabs";
import { useBomActions } from "@/components/manufacturing/bom-actions";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { auditFor } from "@/lib/audit";
import { estimateBomCost } from "@/lib/engine/bom-cost";
import { bomTree } from "@/lib/engine/explode";
import { formatDateTime, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useBomContext } from "@/lib/store/boms";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { bomsUsingItem, bomUsages } from "@/lib/store/usage";

const L = labels.boms;

export default function BomDetail() {
  const { id } = useParams<{ id: string }>();
  const state = useData();
  const bom = state.boms.find((b) => b.id === id);
  const ctx = useBomContext();
  const lk = useLookups();
  const entries = useMemo(() => auditFor(state.audit, "bom", id), [state.audit, id]);
  const cost = useMemo(() => {
    if (!bom || !ctx || bom.type === "phantom") return null;
    try {
      return estimateBomCost(bom, ctx);
    } catch {
      return null;
    }
  }, [bom, ctx]);
  const tree = useMemo(() => (bom && ctx ? bomTree(bom, ctx) : []), [bom, ctx]);
  const usedIn = useMemo(() => (bom ? bomsUsingItem(state, bom.productItemId) : []), [state, bom]);
  const docs = useMemo(() => bomUsages(state, id), [state, id]);
  const actions = useBomActions(bom);

  if (state.status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!bom) return <RecordNotFound backHref="/manufacturing/boms" backLabel={labels.common.backToList} />;

  const product = lk.items.get(bom.productItemId);
  const unit = lk.uoms.get(bom.uomId)?.name ?? "";
  const versions = state.boms.filter((b) => b.productItemId === bom.productItemId).length;

  const banner =
    bom.status === "draft" ? (
      <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{L.draftBanner}</div>
    ) : bom.status === "active" ? (
      <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">{L.lockedActive}</div>
    ) : (
      <div className="rounded-xl border bg-muted px-4 py-2.5 text-sm text-muted-foreground">{L.lockedArchived}</div>
    );

  return (
    <DocumentLayout
      title={bom.name}
      crumbs={[{ label: `${bom.code} · v${bom.version}` }]}
      status={
        <span className="inline-flex items-center gap-2">
          <BomStatusBadge status={bom.status} />
          {bom.isDefault && <DefaultBadge />}
        </span>
      }
      subtitle={
        <span className="font-mono" dir="ltr">
          {bom.code} · v{bom.version}
        </span>
      }
      summary={[
        { label: L.fields.type, value: <BomTypeLabel type={bom.type} /> },
        { label: L.fields.baseQty, value: `${formatQty(bom.baseQty)} ${unit}` },
        ...(bom.type === "manufacture" ? [{ label: L.cost.perUnit, value: formatUnitCost(cost?.unitCost), unit: labels.app.currency }] : []),
      ]}
      closeHref="/manufacturing/boms"
      primary={actions.primary}
      actions={actions.menu}
      banner={banner}
      details={
        <div className="space-y-3">
          <ReadField label={L.fields.productItemId}>
            {product?.name} <span className="font-mono text-xs text-muted-foreground" dir="ltr">{product?.code}</span>
          </ReadField>
          <ReadField label={L.fields.organizationId}>{lk.organizationName}</ReadField>
          <ReadField label={labels.common.createdBy}>{bom.createdBy}</ReadField>
          <ReadField label={labels.common.createdAt}>{formatDateTime(bom.createdAt)}</ReadField>
          <ReadField label={L.fields.activatedBy}>{bom.activatedBy ?? "—"}</ReadField>
          <ReadField label={L.fields.activatedAt}>{formatDateTime(bom.activatedAt)}</ReadField>
          {bom.sourceBomId && (
            <ReadField label={L.fields.version}>
              <Link href={`/manufacturing/boms/${bom.sourceBomId}`} className="text-primary hover:underline">
                {L.audit.fromVersion(state.boms.find((b) => b.id === bom.sourceBomId)?.version ?? bom.version - 1)}
              </Link>
            </ReadField>
          )}
        </div>
      }
      tabs={[
        { key: "components", label: L.tabs.components, icon: Boxes, badge: <TabCount n={bom.components.length} />, content: <BomComponentsTable bom={bom} /> },
        { key: "operations", label: L.tabs.operations, icon: ListOrdered, badge: <TabCount n={bom.operations.length} />, content: <BomOperationsTable bom={bom} /> },
        { key: "byProducts", label: L.tabs.byProducts, icon: Recycle, badge: <TabCount n={bom.byProducts.length} />, content: <BomByProductsTable bom={bom} /> },
        { key: "rules", label: L.tabs.rules, icon: SlidersHorizontal, content: <BomRules bom={bom} /> },
        { key: "tree", label: L.tabs.tree, icon: GitBranch, content: <div className="p-4"><BomTreeTab nodes={tree} /></div> },
        { key: "cost", label: L.tabs.cost, icon: Calculator, content: <BomCostTab bom={bom} cost={cost} /> },
        {
          key: "whereUsed",
          label: L.tabs.whereUsed,
          icon: Network,
          badge: <TabCount n={usedIn.length + docs.length} />,
          content:
            usedIn.length + docs.length ? (
              <SimpleTable
                head={[labels.common.type, labels.common.reference, L.fields.status]}
                rows={[
                  ...usedIn.map((b) => [
                    L.whereUsedBoms,
                    <Link key="l" href={`/manufacturing/boms/${b.id}`} className="text-primary hover:underline">
                      {b.code} v{b.version} — {b.name}
                    </Link>,
                    <BomStatusBadge key="s" status={b.status} />,
                  ]),
                  ...docs.map((u) => [u.kind, u.href ? <Link key="l" href={u.href} className="text-primary hover:underline">{u.label}</Link> : u.label, "—"]),
                ]}
              />
            ) : (
              <EmptyState icon={Network} title={L.whereUsedEmpty} body={null} />
            ),
        },
        { key: "versions", label: L.tabs.versions, icon: Layers, badge: <TabCount n={versions} />, content: <BomVersionsTable bom={bom} /> },
        {
          key: "notes",
          label: L.tabs.notes,
          icon: FileText,
          badge: <TabCount n={bom.attachments.length} />,
          content: (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              {bom.notes ? <NotesEditor value={bom.notes} readOnly label={L.fields.notes} /> : <EmptyState icon={FileText} title={labels.common.none} body={null} />}
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground/80">{L.fields.attachments}</div>
                <Attachments value={bom.attachments} readOnly />
              </div>
            </div>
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
      {actions.dialogs}
    </DocumentLayout>
  );
}
