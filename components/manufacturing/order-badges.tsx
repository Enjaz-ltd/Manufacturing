import Link from "next/link";
import { CircleCheck, CircleDashed, Flame, Lock } from "lucide-react";
import { makeStatusBadge, StatusBadge } from "@/components/common/status-badge";
import { labels } from "@/lib/i18n/labels";
import type { LineAvailability, OrderStatus, WorkOrderStatus } from "@/lib/types/manufacturing";

const L = labels.productionOrders;

export const OrderStatusBadge = makeStatusBadge<OrderStatus>({
  draft: { label: L.statuses.draft, tone: "warning" },
  released: { label: L.statuses.released, tone: "info" },
  in_progress: { label: L.statuses.in_progress, tone: "violet" },
  produced: { label: L.statuses.produced, tone: "success" },
  closed: { label: L.statuses.closed, tone: "neutral" },
  cancelled: { label: L.statuses.cancelled, tone: "danger" },
});

export const AvailabilityBadge = makeStatusBadge<LineAvailability>({
  available: { label: L.availability.available, tone: "success" },
  available_substitute: { label: L.availability.available_substitute, tone: "info" },
  partial: { label: L.availability.partial, tone: "warning" },
  unavailable: { label: L.availability.unavailable, tone: "danger" },
});

export const WorkOrderStatusBadge = makeStatusBadge<WorkOrderStatus>({
  waiting: { label: L.workOrderStatuses.waiting, tone: "neutral" },
  ready: { label: L.workOrderStatuses.ready, tone: "info" },
  in_progress: { label: L.workOrderStatuses.in_progress, tone: "violet" },
  done: { label: L.workOrderStatuses.done, tone: "success" },
});

export function PriorityBadge({ priority }: { priority: string }) {
  if (priority !== "urgent") return <span className="text-muted-foreground">{L.priorities.normal}</span>;
  return (
    <span className="inline-flex items-center gap-1 font-medium text-danger">
      <Flame className="size-3.5" />
      {L.priorities.urgent}
    </span>
  );
}

export function ReadyBadge({ ready }: { ready: boolean | undefined }) {
  if (ready === undefined) return <span className="text-muted-foreground">{L.readiness.none}</span>;
  return ready ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-success">
      <CircleCheck className="size-3.5" />
      {L.readiness.ready}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-warning">
      <CircleDashed className="size-3.5" />
      {L.readiness.notReady}
    </span>
  );
}

export function NoReservationBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral">
      <Lock className="size-3" />
      {L.noReservation}
    </span>
  );
}

export function OverdueBadge() {
  return <StatusBadge label={L.overdue} tone="danger" dot={false} />;
}

export function OrderLink({ id, number }: { id: string; number: string }) {
  return (
    <Link href={`/manufacturing/production-orders/${id}`} className="font-mono text-xs font-semibold text-primary hover:underline" dir="ltr" onClick={(e) => e.stopPropagation()}>
      {number}
    </Link>
  );
}
