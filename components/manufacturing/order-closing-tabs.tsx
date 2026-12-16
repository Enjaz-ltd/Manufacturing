"use client";

import { Wallet } from "lucide-react";
import { useMemo } from "react";
import { EmptyState } from "@/components/common/states";
import { TODAY } from "@/lib/clock";
import { computeClosing, liveClosing, orderWip } from "@/lib/engine/closing";
import { formatAmount, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useClosingContext, useClosingWorld } from "@/lib/store/stock";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { ClosingLink, ClosingSection, CostComparisonTable, VarianceTable, WipMovementTable } from "./closing-parts";

const K = labels.closings;

/** §8.4: planned / target / actual / variance — from the closing document, or a preview while produced. */
export function OrderCostVariance({ order }: { order: ProductionOrder }) {
  const world = useClosingWorld();
  const ctx = useClosingContext();
  const closing = order.status === "closed" ? liveClosing(world, order.id) : null;
  const calc = useMemo(() => (!closing && order.status === "produced" && ctx && order.plannedCost ? computeClosing(world, ctx, order.id, TODAY) : null), [closing, order, world, ctx]);
  const data = closing ?? calc;
  if (!data) return null;
  return (
    <div className="space-y-4 border-t p-4">
      <ClosingSection
        title={K.cost.title}
        aside={closing ? <span className="inline-flex items-center gap-1">{K.viewClosing} <ClosingLink id={closing.id} number={closing.number} /></span> : K.cost.notClosed}
      >
        <CostComparisonTable rows={data.costRows} />
      </ClosingSection>
      <ClosingSection title={K.docTabs.variances} aside={K.cost.targetHint(formatQty(data.targetQty))}>
        <VarianceTable variances={data.variances} total={data.wipBeforeClose} />
      </ClosingSection>
    </div>
  );
}

/** The order's WIP from the journals of its documents; closed orders end at 0.00. */
export function OrderWipTab({ order }: { order: ProductionOrder }) {
  const world = useClosingWorld();
  const settings = useData((s) => s.settings);
  const closing = liveClosing(world, order.id);
  if (!settings) return null;
  const { movements, balance } = orderWip(world, { settings }, order.id);
  if (!movements.length) return <EmptyState icon={Wallet} title={labels.productionOrders.wipEmpty} body={null} />;
  return (
    <div>
      <WipMovementTable movements={movements} />
      <p className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/40 px-3 py-2 text-sm">
        <span className="text-muted-foreground">{closing ? <>{K.viewClosing} <ClosingLink id={closing.id} number={closing.number} /></> : K.wip.title}</span>
        <span className="font-semibold tabular-nums">{K.wip.balance}: {formatAmount(balance)}</span>
      </p>
    </div>
  );
}

