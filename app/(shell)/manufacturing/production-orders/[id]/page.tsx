"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Boxes, Calculator, FileStack, FileText, GitBranch, History, ListOrdered, Recycle, SlidersHorizontal, Wallet } from "lucide-react";
import { useMemo } from "react";
import { ReadField } from "@/components/common/form-field";
import { TabCount } from "@/components/common/simple-table";
import { EmptyState, LoadingSkeleton } from "@/components/common/states";
import { AuditTrail } from "@/components/common/timeline";
import { DocumentLayout } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import { OrderDocumentsTab } from "@/components/inventory/order-documents";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { NoReservationBadge, OrderLink, OrderStatusBadge, OverdueBadge, PriorityBadge, ReadyBadge, AvailabilityBadge } from "@/components/manufacturing/order-badges";
import { useOrderActions } from "@/components/manufacturing/order-dialogs";
import { OrderCostVariance, OrderWipTab } from "@/components/manufacturing/order-closing-tabs";
import { OrderByProductsTable, OrderComponentsTable, OrderCostTab, OrderRulesView, OrderWorkOrdersTable, SubOrdersTree } from "@/components/manufacturing/order-tabs";
import { auditFor } from "@/lib/audit";
import { buildSnapshot } from "@/lib/engine/release";
import { formatDate, formatDateTime, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { isOverdue, remainingOf, useAvailabilityMap, useReleaseContext } from "@/lib/store/orders";

const L = labels.productionOrders;
const F = L.fields;

export default function ProductionOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const state = useData();
  const order = state.productionOrders.find((o) => o.id === id);
  const ctx = useReleaseContext();
  const lk = useLookups();
  const avail = useAvailabilityMap().get(id);
  const entries = useMemo(() => auditFor(state.audit, "productionOrder", id), [state.audit, id]);
  const actions = useOrderActions(order);

  /** Drafts: what the release would fix, without reservation (preview). */
  const view = useMemo(() => {
    if (!order || !ctx) return null;
    if (order.status !== "draft") return order;
    const bom = ctx.boms.find((b) => b.id === order.bomId);
    if (!bom || bom.status !== "active") return order;
    try {
      return { ...order, ...buildSnapshot(order, bom, ctx) };
    } catch {
      return order;
    }
  }, [order, ctx]);

  if (state.status !== "ready" || !view) {
    if (state.status === "ready" && !order) return <RecordNotFound backHref="/manufacturing/production-orders" backLabel={labels.common.backToList} />;
    return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  }
  if (!order) return <RecordNotFound backHref="/manufacturing/production-orders" backLabel={labels.common.backToList} />;

  const preview = order.status === "draft";
  const product = lk.items.get(order.productItemId);
  const unit = lk.uoms.get(order.uomId)?.name ?? "";
  const bom = state.boms.find((b) => b.id === order.bomId);
  const parent = order.parentOrderId ? state.productionOrders.find((o) => o.id === order.parentOrderId) : undefined;
  const subCount = state.productionOrders.filter((o) => o.parentOrderId === order.id).length;
  const docCount = state.goodsIssues.filter((g) => g.productionOrderId === order.id).length + state.goodsReceipts.filter((r) => r.productionOrderId === order.id).length + state.confirmations.filter((c) => c.productionOrderId === order.id).length + state.closings.filter((c) => c.productionOrderId === order.id).length;

  return (
    <DocumentLayout
      title={product?.name ?? order.productItemId}
      crumbs={[{ label: order.number }]}
      status={
        <span className="inline-flex items-center gap-2">
          <OrderStatusBadge status={order.status} />
          <PriorityBadge priority={order.priority} />
          {isOverdue(order) && <OverdueBadge />}
          {order.noReservation && <NoReservationBadge />}
        </span>
      }
      subtitle={<span className="font-mono" dir="ltr">{order.number}</span>}
      summary={[
        { label: L.summary.planned, value: `${formatQty(order.qty)} ${unit}` },
        { label: L.summary.received, value: formatQty(order.receivedQty) },
        { label: L.summary.remaining, value: formatQty(remainingOf(order)) },
        { label: L.summary.scrap, value: formatQty(order.scrapQty) },
        { label: F.unitCost, value: formatUnitCost(view.plannedCost?.unitCost), unit: labels.app.currency },
      ]}
      closeHref="/manufacturing/production-orders"
      primary={actions.primary}
      actions={actions.menu}
      banner={
        parent ? (
          <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">
            {L.sub.parentNote("")} <OrderLink id={parent.id} number={parent.number} />
          </div>
        ) : undefined
      }
      details={
        <div className="space-y-3">
          <ReadField label={F.product}>
            {product?.name} <span className="font-mono text-xs text-muted-foreground" dir="ltr">{product?.code}</span>
          </ReadField>
          <ReadField label={F.bom}>
            {bom ? (
              <Link href={`/manufacturing/boms/${bom.id}`} className="text-primary hover:underline">
                {bom.code} · v{bom.version}
              </Link>
            ) : (
              "—"
            )}
          </ReadField>
          <ReadField label={F.date}>{formatDate(order.date)}</ReadField>
          <ReadField label={F.plannedStart}>{formatDate(order.plannedStart)}</ReadField>
          <ReadField label={F.plannedEnd}>{formatDate(order.plannedEnd)}</ReadField>
          <ReadField label={F.receiptWarehouse}>{lk.warehouses.get(order.receiptWarehouseId)?.name ?? "—"}</ReadField>
          <ReadField label={F.source}>
            {L.sources[order.source]} {order.salesOrderRef && <span className="font-mono text-xs" dir="ltr">{order.salesOrderRef}</span>}
          </ReadField>
          {view.plannedProductionQty > 0 && <ReadField label={F.plannedProductionQty}>{formatQty(view.plannedProductionQty)} {unit}</ReadField>}
          {avail && (
            <>
              <ReadField label={F.availability}>{order.noReservation ? <NoReservationBadge /> : <AvailabilityBadge status={avail.overall} />}</ReadField>
              <ReadField label={F.readiness}><ReadyBadge ready={avail.ready} /></ReadField>
            </>
          )}
          <ReadField label={labels.common.createdBy}>{order.createdBy}</ReadField>
          <ReadField label={labels.common.createdAt}>{formatDateTime(order.createdAt)}</ReadField>
          {order.releasedAt && <ReadField label={L.actions.release}>{order.releasedBy} · {formatDateTime(order.releasedAt)}</ReadField>}
          {order.noReservationBy && <ReadField label={L.noReservation}>{order.noReservationBy.user} · {formatDateTime(order.noReservationBy.at)}</ReadField>}
        </div>
      }
      tabs={[
        { key: "components", label: L.tabs.components, icon: Boxes, badge: <TabCount n={view.components.length} />, content: <OrderComponentsTable order={view} availability={avail} preview={preview} /> },
        { key: "workOrders", label: L.tabs.workOrders, icon: ListOrdered, badge: <TabCount n={view.workOrders.length} />, content: <OrderWorkOrdersTable order={view} preview={preview} /> },
        { key: "byProducts", label: L.tabs.byProducts, icon: Recycle, badge: <TabCount n={view.byProducts.length} />, content: <OrderByProductsTable order={view} /> },
        { key: "cost", label: L.tabs.cost, icon: Calculator, content: (
            <>
              <OrderCostTab order={view} preview={preview} />
              <OrderCostVariance order={order} />
            </>
          ),
        },
        { key: "rules", label: L.tabs.rules, icon: SlidersHorizontal, content: <OrderRulesView order={view} /> },
        { key: "subOrders", label: L.tabs.subOrders, icon: GitBranch, badge: <TabCount n={subCount} />, content: <SubOrdersTree orderId={order.id} /> },
        { key: "documents", label: L.tabs.documents, icon: FileStack, badge: <TabCount n={docCount} />, content: <OrderDocumentsTab orderId={order.id} /> },
        { key: "wip", label: L.tabs.wip, icon: Wallet, content: <OrderWipTab order={order} /> },
        {
          key: "notes",
          label: L.tabs.notes,
          icon: FileText,
          content: <div className="p-4">{order.notes ? <NotesEditor value={order.notes} readOnly label={F.notes} /> : <EmptyState icon={FileText} title={labels.common.none} body={null} />}</div>,
        },
        { key: "audit", label: L.tabs.audit, icon: History, badge: <TabCount n={entries.length} />, content: <div className="p-4"><AuditTrail entries={entries} /></div> },
      ]}
    >
      {actions.dialogs}
    </DocumentLayout>
  );
}
