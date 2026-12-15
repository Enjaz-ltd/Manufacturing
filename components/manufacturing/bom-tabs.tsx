"use client";

import Link from "next/link";
import { AlertTriangle, Ghost } from "lucide-react";
import { FieldGrid, ReadField } from "@/components/common/form-field";
import { KPICard, KPIGrid } from "@/components/common/kpi-card";
import { SimpleTable } from "@/components/common/simple-table";
import { EmptyState } from "@/components/common/states";
import { TreeView, type TreeNode } from "@/components/common/tree-view";
import { Section } from "@/components/documents/document-layout";
import { NotesEditor } from "@/components/documents/notes-editor";
import type { BomCost } from "@/lib/engine/bom-cost";
import { componentKind, type BomTreeNode } from "@/lib/engine/explode";
import { formatAmount, formatHours, formatPct, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import type { Bom } from "@/lib/types/manufacturing";
import { BomStatusBadge, DefaultBadge, KindBadge } from "./bom-badges";

const L = labels.boms;

function useNames() {
  const lk = useLookups();
  const centers = useData((s) => s.workCenters);
  return {
    lk,
    item: (id: string) => lk.items.get(id),
    uom: (id: string) => lk.uoms.get(id)?.name ?? id,
    wh: (id: string | null) => (id ? (lk.warehouses.get(id)?.code ?? id) : L.defaultWarehouse),
    center: (id: string) => centers.find((w) => w.id === id),
  };
}

function ItemCell({ itemId }: { itemId: string }) {
  const { item } = useNames();
  const i = item(itemId);
  return (
    <div className="min-w-40">
      <div className="font-medium">{i?.name ?? itemId}</div>
      <div className="font-mono text-[11px] text-muted-foreground" dir="ltr">
        {i?.code}
      </div>
    </div>
  );
}

const opLabel = (bom: Bom, seq: number | null) => {
  if (seq === null) return <span className="text-muted-foreground">—</span>;
  const op = bom.operations.find((o) => o.seq === seq);
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono text-xs">{seq}</span> {op?.name}
    </span>
  );
};

export function BomComponentsTable({ bom }: { bom: Bom }) {
  const n = useNames();
  const boms = useData((s) => s.boms);
  const items = useData((s) => s.reference?.items ?? []);
  const comps = [...bom.components].sort((a, b) => a.seq - b.seq);
  if (!comps.length) return <EmptyState title={L.noComponents} body={null} />;
  const C = L.comp;
  return (
    <SimpleTable
      head={[C.seq, C.itemId, C.kind, C.qty, C.scrapPct, C.bomOperationSeq, C.issueWarehouseId, C.issueMethod, C.substitutes]}
      align={["start", "start", "start", "end", "end", "start", "start", "start", "start"]}
      rows={comps.map((c) => [
        <span key="s" className="font-mono text-xs">{c.seq}</span>,
        <ItemCell key="i" itemId={c.itemId} />,
        <KindBadge key="k" kind={componentKind({ boms, items }, c.itemId)} />,
        <span key="q" className="whitespace-nowrap tabular-nums">
          {formatQty(c.qty)} {n.uom(c.uomId)}
          {c.isFixedQty && <span className="ms-1.5 rounded bg-info-soft px-1 text-[10px] text-info">{L.fixed}</span>}
        </span>,
        <span key="sc" className="tabular-nums">{c.scrapPct ? formatPct(c.scrapPct) : "—"}</span>,
        <span key="o">{opLabel(bom, c.bomOperationSeq)}</span>,
        <span key="w" className={c.issueWarehouseId ? "" : "text-muted-foreground"}>{n.wh(c.issueWarehouseId)}</span>,
        <span key="im" className="whitespace-nowrap">{L.issueMethods[c.issueMethod]}</span>,
        c.substitutes.length ? (
          <span key="sb" className="text-primary">{L.substitutesCount(c.substitutes.length)}</span>
        ) : (
          <span key="sb" className="whitespace-nowrap text-muted-foreground">{L.noSubstitutes}</span>
        ),
      ])}
      expand={(i) => {
        const c = comps[i];
        if (!c.substitutes.length) return null;
        const S = L.sub;
        return (
          <div className="space-y-2 rounded-lg border bg-card p-2">
            <div className="text-xs text-muted-foreground">
              {L.comp.substitutionStrategy}: <span className="font-medium text-foreground">{L.strategies[c.substitutionStrategy]}</span>
            </div>
            <SimpleTable
              head={[S.priority, S.itemId, S.equivalentQty, S.notes]}
              align={["center", "start", "end", "start"]}
              rows={[...c.substitutes]
                .sort((a, b) => a.priority - b.priority)
                .map((s) => [
                  s.priority,
                  <ItemCell key="i" itemId={s.itemId} />,
                  <span key="q" className="tabular-nums">
                    {formatQty(s.equivalentQty)} {n.uom(s.uomId)} <span className="text-xs text-muted-foreground">{S.perOne(n.uom(c.uomId))}</span>
                  </span>,
                  s.notes || "—",
                ])}
            />
          </div>
        );
      }}
    />
  );
}

export function BomOperationsTable({ bom }: { bom: Bom }) {
  const n = useNames();
  const templates = useData((s) => s.operations);
  const ops = [...bom.operations].sort((a, b) => a.seq - b.seq);
  if (!ops.length) return <EmptyState title={bom.type === "phantom" ? L.phantomNoOps : L.noOperations} body={null} />;
  const O = L.op;
  return (
    <SimpleTable
      head={[O.seq, O.name, O.workCenterId, O.runMinutes, O.workers, O.machineMinutes, O.waitMinutes, O.qualityFormId]}
      align={["start", "start", "start", "end", "end", "end", "end", "start"]}
      rows={ops.map((o) => {
        const wc = n.center(o.workCenterId);
        const tpl = o.operationId ? templates.find((t) => t.id === o.operationId) : undefined;
        return [
          <span key="s" className="font-mono text-xs">{o.seq}</span>,
          <div key="n">
            <div className="font-medium">{o.name}</div>
            {tpl && (
              <Link href={`/manufacturing/operations/${tpl.id}`} className="font-mono text-[11px] text-primary hover:underline" dir="ltr">
                {tpl.code}
              </Link>
            )}
          </div>,
          wc ? (
            <Link key="c" href={`/manufacturing/work-centers/${wc.id}`} className="text-primary hover:underline">
              {wc.name}
            </Link>
          ) : (
            o.workCenterId
          ),
          <span key="r" className="tabular-nums">{formatQty(o.runMinutes, 2)}</span>,
          o.workers === null ? <span key="w" className="text-xs text-muted-foreground">{L.workersFromCenter(wc?.defaultWorkers ?? null)}</span> : <span key="w" className="tabular-nums">{o.workers}</span>,
          o.usesMachine ? <span key="m" className="tabular-nums">{formatQty(o.machineMinutes, 2)}</span> : <span key="m" className="text-muted-foreground">—</span>,
          o.waitMinutes ? <span key="wt" className="tabular-nums text-muted-foreground">{formatQty(o.waitMinutes, 2)}</span> : <span key="wt" className="text-muted-foreground">—</span>,
          o.qualityFormId ? n.lk.qualityForms.get(o.qualityFormId)?.name : <span key="f" className="text-muted-foreground">—</span>,
        ];
      })}
      expand={(i) => (ops[i].instructions ? <NotesEditor value={ops[i].instructions} readOnly label={L.op.instructions} /> : null)}
    />
  );
}

export function BomByProductsTable({ bom }: { bom: Bom }) {
  const n = useNames();
  if (!bom.byProducts.length) return <EmptyState title={bom.type === "phantom" ? L.phantomNoOps : L.noByProducts} body={null} />;
  const B = L.bp;
  const total = bom.byProducts.reduce((a, b) => a + b.costSharePct, 0);
  return (
    <SimpleTable
      head={[B.itemId, B.qty, B.bomOperationSeq, B.costSharePct]}
      align={["start", "end", "start", "end"]}
      rows={bom.byProducts.map((b) => [
        <ItemCell key="i" itemId={b.itemId} />,
        <span key="q" className="tabular-nums">{formatQty(b.qty)} {n.uom(b.uomId)}</span>,
        <span key="o">{opLabel(bom, b.bomOperationSeq)}</span>,
        <span key="p" className="tabular-nums">{formatPct(b.costSharePct)}</span>,
      ])}
      foot={[L.byProductShareTotal, "", "", <span key="t" className="tabular-nums">{formatPct(total)}</span>]}
    />
  );
}

export function BomRules({ bom }: { bom: Bom }) {
  const n = useNames();
  const F = L.fields;
  if (bom.type === "phantom")
    return (
      <div className="p-4">
        <EmptyState icon={Ghost} title={L.phantomNoOps} body={L.typeHints.phantom} />
      </div>
    );
  return (
    <div className="space-y-3 p-4">
      <FieldGrid>
        <ReadField label={F.consumptionPolicy}>
          {L.policies[bom.consumptionPolicy]} <span className="text-xs text-muted-foreground">— {L.policyHints[bom.consumptionPolicy]}</span>
        </ReadField>
        <ReadField label={F.issueTolerancePct}>{bom.consumptionPolicy === "strict" ? formatPct(bom.issueTolerancePct) : <span className="text-muted-foreground">{L.toleranceStrictOnly}</span>}</ReadField>
        <ReadField label={F.overproductionPct}>{formatPct(bom.overproductionPct)}</ReadField>
        <ReadField label={F.readiness}>{L.readiness[bom.readiness]}</ReadField>
        <ReadField label={F.productScrapPct}>{formatPct(bom.productScrapPct)}</ReadField>
        <ReadField label={F.receiptWarehouseId}>{bom.receiptWarehouseId ? `${n.lk.warehouses.get(bom.receiptWarehouseId)?.code} — ${n.lk.warehouses.get(bom.receiptWarehouseId)?.name}` : L.noReceiptWarehouse}</ReadField>
      </FieldGrid>
    </div>
  );
}

export function BomTreeTab({ nodes }: { nodes: BomTreeNode[] }) {
  const n = useNames();
  const boms = useData((s) => s.boms);
  const toNode = (t: BomTreeNode): TreeNode => {
    const i = n.item(t.itemId);
    const child = t.bomId ? boms.find((b) => b.id === t.bomId) : undefined;
    return {
      id: t.id,
      label: (
        <span className="inline-flex items-center gap-2">
          {i?.name ?? t.itemId}
          <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
            {i?.code}
          </span>
          {child && (
            <Link href={`/manufacturing/boms/${child.id}`} className="rounded bg-primary/5 px-1 font-mono text-[11px] text-primary hover:underline" dir="ltr">
              {child.code} · v{child.version}
            </Link>
          )}
        </span>
      ),
      badge: t.cycle ? <span className="ms-2 text-xs text-danger">{L.tree.cycle}</span> : undefined,
      cells: [
        <span key="q">
          {formatQty(t.qty)} {n.uom(t.uomId)}
          {t.isFixedQty && <span className="ms-1 text-[10px] text-info">{L.fixed}</span>}
        </span>,
        <KindBadge key="k" kind={t.kind} />,
      ],
      children: t.children.map(toNode),
    };
  };
  if (!nodes.length) return <EmptyState title={L.noComponents} body={null} />;
  return <TreeView nodes={nodes.map(toNode)} columns={[L.tree.qty, L.tree.kind]} defaultExpandedDepth={3} />;
}

export function BomCostTab({ bom, cost }: { bom: Bom; cost: BomCost | null }) {
  const n = useNames();
  const C = L.cost;
  if (bom.type === "phantom") return <EmptyState icon={Ghost} title={L.typeHints.phantom} body={null} />;
  if (!cost) return <EmptyState icon={AlertTriangle} title={L.tree.cycle} body={null} />;
  const t = cost.totals;
  const unit = n.uom(bom.uomId);
  const per = (v: number) => formatUnitCost(v / cost.qty);
  return (
    <div className="space-y-4 p-4">
      <KPIGrid className="xl:grid-cols-4">
        <KPICard label={C.perBase(`${formatQty(bom.baseQty)} ${unit}`)} value={formatAmount(t.net)} hint={labels.app.currency} tone="info" />
        <KPICard label={`${C.perUnit} (${unit})`} value={formatUnitCost(cost.unitCost)} hint={labels.app.currency} tone="success" />
        <KPICard label={C.materials} value={formatAmount(t.materials)} hint={`${C.perUnit}: ${per(t.materials)}`} tone="neutral" />
        <KPICard label={C.laborMachine} value={formatAmount(t.labor + t.machine + t.setupLabor + t.setupMachine)} hint={`${C.setup}: ${formatAmount(t.setupLabor + t.setupMachine)}`} tone="violet" />
      </KPIGrid>
      {cost.missingCosts > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning">
          <AlertTriangle className="size-3.5" />
          {C.missing(cost.missingCosts)}
        </div>
      )}

      <Section title={C.materials} className="p-0">
        <SimpleTable
          head={[C.line, C.qty, C.unitCost, C.source, C.amount]}
          align={["start", "end", "end", "start", "end"]}
          rows={cost.materials.map((m) => [
            <div key="i">
              <ItemCell itemId={m.itemId} />
              {m.fromPhantom.length > 0 && <div className="text-[11px] text-violet">{L.fromPhantom(m.fromPhantom.join(" ← "))}</div>}
            </div>,
            <span key="q" className="tabular-nums">{formatQty(m.qty)} {n.uom(m.uomId)}</span>,
            <span key="u" className="tabular-nums">{formatUnitCost(m.unitCost)}</span>,
            <span key="s" className={m.source === "none" ? "text-warning" : "text-muted-foreground"}>{C.sources[m.source]}</span>,
            <span key="a" className="tabular-nums">{formatAmount(m.amount)}</span>,
          ])}
          foot={[C.total, "", "", "", <span key="t" className="tabular-nums">{formatAmount(t.materials)}</span>]}
        />
      </Section>

      {cost.operations.length > 0 && (
        <Section title={C.laborMachine} className="p-0">
          <SimpleTable
            head={[C.line, L.op.workCenterId, C.hours, L.op.workers, C.labor, `${C.machine} (${C.hours})`, C.machine]}
            align={["start", "start", "end", "end", "end", "end", "end"]}
            rows={[
              ...cost.operations.map((o) => [
                C.operationLine(o.seq, o.name),
                n.center(o.workCenterId)?.name ?? o.workCenterId,
                <span key="h" className="tabular-nums">{formatHours(o.runHours)}</span>,
                <span key="w" className="tabular-nums">{o.workers}</span>,
                <span key="l" className="tabular-nums">{formatAmount(o.labor)}</span>,
                <span key="mh" className="tabular-nums">{o.machineHours ? formatHours(o.machineHours) : "—"}</span>,
                <span key="m" className="tabular-nums">{formatAmount(o.machine)}</span>,
              ]),
              ...cost.setups.map((s) => [
                <span key="n" className="text-muted-foreground">{C.setup}</span>,
                n.center(s.workCenterId)?.name ?? s.workCenterId,
                <span key="h" className="tabular-nums">{formatHours(s.hours)}</span>,
                <span key="w" className="tabular-nums">{s.workers}</span>,
                <span key="l" className="tabular-nums">{formatAmount(s.labor)}</span>,
                <span key="mh" className="tabular-nums">{formatHours(s.hours)}</span>,
                <span key="m" className="tabular-nums">{formatAmount(s.machine)}</span>,
              ]),
            ]}
            foot={[C.total, "", "", "", <span key="l" className="tabular-nums">{formatAmount(t.laborAll)}</span>, "", <span key="m" className="tabular-nums">{formatAmount(t.machineAll)}</span>]}
          />
        </Section>
      )}

      <Section title={C.total} className="p-0">
        <SimpleTable
          head={[C.line, C.amount, C.perUnit]}
          align={["start", "end", "end"]}
          rows={[
            [C.materials, formatAmount(t.materials), per(t.materials)],
            [C.labor, formatAmount(t.labor), per(t.labor)],
            [C.machine, formatAmount(t.machine), per(t.machine)],
            [C.setup, formatAmount(t.setupLabor + t.setupMachine), per(t.setupLabor + t.setupMachine)],
            ...cost.byProducts.map((b) => [
              <span key="b" className="text-muted-foreground">
                − {n.item(b.itemId)?.name} ({formatPct(b.sharePct)})
              </span>,
              `−${formatAmount(b.amount)}`,
              `−${per(b.amount)}`,
            ]),
          ]}
          foot={[C.total, formatAmount(t.net), formatUnitCost(cost.unitCost)]}
        />
      </Section>
      <p className="text-xs text-muted-foreground">{C.note}</p>
    </div>
  );
}

export function BomVersionsTable({ bom }: { bom: Bom }) {
  const all = useData((s) => s.boms);
  const versions = all.filter((b) => b.productItemId === bom.productItemId).sort((a, b) => a.version - b.version);
  return (
    <SimpleTable
      head={[L.fields.version, L.fields.code, L.fields.name, L.fields.type, L.fields.status, L.fields.isDefault, L.fields.activatedAt]}
      rowClassName={(i) => (versions[i].id === bom.id ? "bg-primary/5" : undefined)}
      rows={versions.map((v) => [
        <span key="v" className="font-mono text-xs">v{v.version}</span>,
        v.id === bom.id ? (
          <span key="c" className="font-mono text-xs font-semibold" dir="ltr">{v.code}</span>
        ) : (
          <Link key="c" href={`/manufacturing/boms/${v.id}`} className="font-mono text-xs text-primary hover:underline" dir="ltr">
            {v.code}
          </Link>
        ),
        v.name,
        L.types[v.type],
        <BomStatusBadge key="s" status={v.status} />,
        v.isDefault ? <DefaultBadge key="d" /> : "—",
        v.activatedAt ? `${v.activatedAt.slice(0, 10)} · ${v.activatedBy}` : "—",
      ])}
    />
  );
}
