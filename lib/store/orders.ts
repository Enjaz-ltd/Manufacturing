"use client";

import { useMemo } from "react";
import type { ReleaseContext } from "@/lib/engine/release";
import { isOpen, orderAvailability, type OrderAvailability } from "@/lib/engine/reservation";
import { TODAY } from "@/lib/clock";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { useData } from "./data";

/** Everything release / planned cost / reservation need, memoised from the store (null until loaded). */
export function useReleaseContext(): ReleaseContext | null {
  const boms = useData((s) => s.boms);
  const reference = useData((s) => s.reference);
  const workCenters = useData((s) => s.workCenters);
  const rates = useData((s) => s.overheadRates);
  const settings = useData((s) => s.settings);
  const balances = useData((s) => s.balances);
  return useMemo(
    () =>
      reference && settings
        ? { boms, items: reference.items, uoms: reference.uoms, workCenters, rates, settings, balances, organizationId: reference.organization.id }
        : null,
    [boms, reference, workCenters, rates, settings, balances],
  );
}

/** PO-9 availability and readiness of every open order (live: follows stock and other orders). */
export function useAvailabilityMap(): Map<string, OrderAvailability> {
  const orders = useData((s) => s.productionOrders);
  const balances = useData((s) => s.balances);
  return useMemo(() => new Map(orders.filter(isOpen).map((o) => [o.id, orderAvailability(o, orders, balances)])), [orders, balances]);
}

/** Planned end passed and not produced yet. */
export const isOverdue = (o: Pick<ProductionOrder, "status" | "plannedEnd">) => (o.status === "released" || o.status === "in_progress") && o.plannedEnd < TODAY;

/** Remaining to receive (0 once produced: the last receipt finishes the order) */
export const remainingOf = (o: Pick<ProductionOrder, "qty" | "receivedQty" | "status">) =>
  o.status === "cancelled" || o.status === "produced" || o.status === "closed" ? 0 : Math.max(0, o.qty - o.receivedQty);
