"use client";

import { SimpleTable } from "@/components/common/simple-table";
import { ItemSelect, WorkCenterSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField } from "@/components/common/form-field";
import { StatusBadge } from "@/components/common/status-badge";
import { BASES, isPercentBasis, selectRule } from "@/lib/engine/overhead";
import { formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { OverheadBasis, OverheadRate, OverheadScope } from "@/lib/types/manufacturing";
import Link from "next/link";

const L = labels.overheadRates;

/** "16 لكل ساعة" / "10%" */
export function RateValue({ basis, rate }: { basis: OverheadBasis; rate: number }) {
  return (
    <span className="tabular-nums whitespace-nowrap">
      {isPercentBasis(basis) ? `${formatQty(rate, 4)}%` : `${formatQty(rate, 4)} ${L.rateUnit[basis]}`}
    </span>
  );
}

/** Name of the scope reference (work center, item group or product). */
export function useScopeRefName() {
  const lk = useLookups();
  const centers = useData((s) => s.workCenters);
  const reference = useData((s) => s.reference);
  const groups = reference?.itemGroups ?? [];
  return (scope: OverheadScope, id: string | null) => {
    if (scope === "all" || !id) return null;
    if (scope === "work_center") return centers.find((w) => w.id === id)?.name ?? id;
    if (scope === "product") return lk.items.get(id)?.name ?? id;
    return groups.find((g) => g.id === id)?.name ?? id;
  };
}

export function ScopeLabel({ scope, refId }: { scope: OverheadScope; refId: string | null }) {
  const refName = useScopeRefName()(scope, refId);
  return (
    <span className="whitespace-nowrap">
      {L.scopes[scope]}
      {refName && <span className="text-muted-foreground"> · {refName}</span>}
    </span>
  );
}

const levelTone = { product: "violet", item_category: "info", work_center: "warning", all: "neutral" } as const;

/** OH-5 explained: the rule that applies for each basis given a product and a work center. */
export function OverheadSimulator({
  productId,
  workCenterId,
  onProduct,
  onWorkCenter,
  highlightId,
  rates: ratesOverride,
}: {
  productId: string | null;
  workCenterId: string | null;
  onProduct: (v: string | null) => void;
  onWorkCenter: (v: string | null) => void;
  highlightId?: string;
  /** Rules to simulate with (defaults to the stored ones) — the form passes its draft */
  rates?: OverheadRate[];
}) {
  const stored = useData((s) => s.overheadRates);
  const rates = ratesOverride ?? stored;
  const lk = useLookups();
  const S = L.simulator;
  const product = productId ? lk.items.get(productId) : undefined;
  const rows = BASES.map((b) => ({ basis: b, ...selectRule(rates, b, { product, workCenterId }) }));
  const ruleCell = (r: OverheadRate | null) =>
    r ? (
      <Link href={`/manufacturing/overhead-rates/${r.id}`} className={r.id === highlightId ? "font-semibold text-primary underline" : "text-primary hover:underline"}>
        {r.code} — {r.name}
      </Link>
    ) : (
      <span className="text-muted-foreground">{S.none}</span>
    );
  return (
    <div className="space-y-3 p-4">
      <p className="text-xs text-muted-foreground">{S.hint}</p>
      <FieldGrid cols={2}>
        <FormField label={S.product}>
          <ItemSelect value={productId} onChange={onProduct} clearable filter={(i) => i.category === "finished" || i.category === "semi"} />
        </FormField>
        <FormField label={S.workCenter}>
          <WorkCenterSelect value={workCenterId} onChange={onWorkCenter} clearable />
        </FormField>
      </FieldGrid>
      <div className="rounded-lg border">
        <SimpleTable
          head={[S.basis, S.applied, labels.overheadRates.fields.rate, S.level, S.skipped]}
          rowClassName={(i) => (rows[i].rule?.id === highlightId ? "bg-primary/5" : undefined)}
          rows={rows.map((r) => [
            L.bases[r.basis],
            ruleCell(r.rule),
            r.rule ? <RateValue key="v" basis={r.basis} rate={r.rule.rate} /> : "—",
            r.rule ? <StatusBadge key="l" label={S.levels[r.rule.scope]} tone={levelTone[r.rule.scope]} dot={false} /> : "—",
            r.skipped.length ? <span key="s" className="text-xs text-muted-foreground line-through">{r.skipped.map((x) => x.code).join("، ")}</span> : "—",
          ])}
        />
      </div>
      <p className="text-xs text-muted-foreground">{L.priorityNote}</p>
    </div>
  );
}
