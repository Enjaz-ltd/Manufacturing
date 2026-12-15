"use client";

import { useMemo } from "react";
import type { CostContext } from "@/lib/engine/bom-cost";
import { useData } from "./data";

/** Everything the explosion/cost engine needs, memoised from the store (null until loaded). */
export function useBomContext(): CostContext | null {
  const boms = useData((s) => s.boms);
  const reference = useData((s) => s.reference);
  const workCenters = useData((s) => s.workCenters);
  return useMemo(() => (reference ? { boms, items: reference.items, uoms: reference.uoms, workCenters } : null), [boms, reference, workCenters]);
}
