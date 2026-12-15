"use client";

import { useRouter } from "next/navigation";
import { AlertTriangle, Boxes, FileText, ListOrdered, Plus, Recycle, Replace, Save } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Attachments } from "@/components/common/attachments";
import { ItemSelect, OperationSelect, QualityFormSelect, WarehouseSelect, WorkCenterSelect } from "@/components/common/entity-selects";
import { FieldGrid, FormField, NumberInput, ReadField } from "@/components/common/form-field";
import { Modal } from "@/components/common/modal";
import { SearchableSelect, type SelectOption } from "@/components/common/searchable-select";
import { TabCount } from "@/components/common/simple-table";
import { DocumentLayout, Section } from "@/components/documents/document-layout";
import { CellInput, LinesGrid, type LineColumn } from "@/components/documents/lines-grid";
import { NotesEditor } from "@/components/documents/notes-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BOM_MSG, emptyBom, hasErrors, nextVersion, operationFromTemplate, validateBom, type BomDraft, type BomErrors } from "@/lib/engine/boms";
import { componentKind } from "@/lib/engine/explode";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan, useSession } from "@/lib/store/session";
import type { Bom, BomByProduct, BomComponent, BomOperation, BomSubstitute } from "@/lib/types/manufacturing";
import type { Item } from "@/lib/types/reference";
import { BomStatusBadge, KindBadge } from "./bom-badges";

const L = labels.boms;
const F = L.fields;

let seq = 0;
const lid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

const enumOptions = (m: Record<string, string>): SelectOption[] => Object.entries(m).map(([value, label]) => ({ value, label }));

/** Message under a grid cell. */
function Cell({ error, children }: { error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {children}
      {error && <p className="mt-0.5 text-[10px] leading-tight text-danger">{error}</p>}
    </div>
  );
}

/** Units the item can be counted in (base unit first). */
function useUomOptions() {
  const lk = useLookups();
  return (item: Item | undefined): SelectOption[] =>
    item ? [item.baseUomId, ...item.uoms.map((u) => u.uomId).filter((u) => u !== item.baseUomId)].map((id) => ({ value: id, label: lk.uoms.get(id)?.name ?? id })) : [];
}

export function BomForm({ original }: { original?: Bom }) {
  const router = useRouter();
  const state = useData();
  const save = useData((s) => s.saveBom);
  const userName = useSession((s) => s.user.name);
  const lk = useLookups();
  const uomOptions = useUomOptions();
  const isNew = !original;
  const allowed = useCan(isNew ? "Manufacturing.Boms.Create" : "Manufacturing.Boms.Edit");
  const locked = !!original && original.status !== "draft"; // BOM-7
  const ro = !allowed || locked;

  const [draft, setDraft] = useState<BomDraft>(() => (original ? structuredClone(original) : emptyBom(state.reference!.organization.id)));
  const [submitted, setSubmitted] = useState(false);
  const [subsFor, setSubsFor] = useState<string | null>(null);
  const [pickOp, setPickOp] = useState(false);
  const [template, setTemplate] = useState<string | null>(null);

  const ctx = { boms: state.boms, reference: state.reference!, workCenters: state.workCenters, operations: state.operations, original };
  const all = useMemo(() => validateBom(draft, ctx), [draft, state.boms, state.reference, state.workCenters, state.operations, original]); // eslint-disable-line react-hooks/exhaustive-deps
  // Everything is checked live; "required" waits for the first save attempt.
  const errors: BomErrors = useMemo(() => {
    if (submitted) return all;
    const strip = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== BOM_MSG.required)) as T;
    const stripMap = <T extends object>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, strip(v)]));
    return { header: strip(all.header), components: stripMap(all.components), substitutes: stripMap(all.substitutes), operations: stripMap(all.operations), byProducts: stripMap(all.byProducts), general: all.general };
  }, [all, submitted]);

  const set = <K extends keyof BomDraft>(k: K, v: BomDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const product = lk.items.get(draft.productItemId);
  const phantom = draft.type === "phantom";
  const H = errors.header;

  const opOptions: SelectOption[] = [...draft.operations].sort((a, b) => a.seq - b.seq).map((o) => ({ value: String(o.seq), label: `${o.seq} ${o.name}` }));
  const opSelect = (value: number | null, onChange: (v: number | null) => void, invalid?: boolean) => (
    <SearchableSelect value={value === null ? null : String(value)} onChange={(v) => onChange(v ? Number(v) : null)} options={opOptions} clearable placeholder="—" invalid={invalid} className="h-7 min-w-28" />
  );

  const onProduct = (id: string | null) => {
    const item = id ? lk.items.get(id) : undefined;
    setDraft((d) => ({
      ...d,
      productItemId: id ?? "",
      uomId: item?.baseUomId ?? "",
      name: !d.name || d.name === lk.items.get(d.productItemId)?.name ? (item?.name ?? "") : d.name,
      code: !d.code && item ? `BOM-${item.code}` : d.code,
      version: isNew && id ? nextVersion(state.boms, id) : d.version,
    }));
  };

  const onType = (t: string | null) => {
    if (!t) return;
    setDraft((d) => ({ ...d, type: t as BomDraft["type"], ...(t === "phantom" ? { productScrapPct: 0 } : {}) }));
  };

  const onSave = () => {
    setSubmitted(true);
    if (hasErrors(validateBom(draft, ctx))) {
      toast.error(L.fixErrors);
      return;
    }
    const id = save(draft);
    toast.success(isNew ? L.created : L.saved);
    router.push(`/manufacturing/boms/${id}`);
  };

  // ---- Components -------------------------------------------------------
  const C = L.comp;
  const compErr = (id: string) => errors.components[id] ?? {};
  const subErrCount = (c: BomComponent) => c.substitutes.filter((_, i) => errors.substitutes[`${c.id}:${i}`]).length;
  const componentCols: LineColumn<BomComponent>[] = [
    { id: "seq", header: C.seq, width: "4.5rem", cell: (r) => r.seq, edit: (r, _i, u) => <NumberInput value={r.seq} onChange={(v) => u({ seq: v ?? 0 })} decimals={0} className="h-7" /> },
    {
      id: "item",
      header: C.itemId,
      required: true,
      width: "15rem",
      cell: (r) => lk.items.get(r.itemId)?.name,
      edit: (r, _i, u) => (
        <Cell error={compErr(r.id).itemId}>
          <ItemSelect
            value={r.itemId || null}
            onChange={(v) => u({ itemId: v ?? "", uomId: v ? (lk.items.get(v)?.baseUomId ?? "") : "", substitutes: [] })}
            invalid={!!compErr(r.id).itemId}
            className="h-7"
          />
        </Cell>
      ),
    },
    { id: "kind", header: C.kind, cell: (r) => (r.itemId ? <KindBadge kind={componentKind({ boms: state.boms, items: state.reference!.items }, r.itemId)} /> : null) },
    {
      id: "qty",
      header: C.qty,
      required: true,
      width: "7rem",
      align: "end",
      cell: (r) => r.qty,
      edit: (r, _i, u) => (
        <Cell error={compErr(r.id).qty}>
          <NumberInput value={r.qty} onChange={(v) => u({ qty: v as number })} decimals={4} invalid={!!compErr(r.id).qty} className="h-7" />
        </Cell>
      ),
    },
    {
      id: "uom",
      header: C.uomId,
      width: "7rem",
      cell: (r) => lk.uoms.get(r.uomId)?.name,
      edit: (r, _i, u) => (
        <Cell error={compErr(r.id).uomId}>
          <SearchableSelect value={r.uomId || null} onChange={(v) => u({ uomId: v ?? "" })} options={uomOptions(lk.items.get(r.itemId))} invalid={!!compErr(r.id).uomId} className="h-7" />
        </Cell>
      ),
    },
    { id: "fixed", header: C.isFixedQty, align: "center", cell: (r) => (r.isFixedQty ? labels.common.yes : "—"), edit: (r, _i, u) => <Switch size="sm" checked={r.isFixedQty} onCheckedChange={(v) => u({ isFixedQty: v })} /> },
    {
      id: "scrap",
      header: C.scrapPct,
      width: "5.5rem",
      align: "end",
      cell: (r) => r.scrapPct,
      edit: (r, _i, u) => (
        <Cell error={compErr(r.id).scrapPct}>
          <NumberInput value={r.scrapPct} onChange={(v) => u({ scrapPct: v as number })} decimals={2} invalid={!!compErr(r.id).scrapPct} className="h-7" />
        </Cell>
      ),
    },
    { id: "op", header: C.bomOperationSeq, cell: (r) => r.bomOperationSeq ?? "—", edit: (r, _i, u) => <Cell error={compErr(r.id).bomOperationSeq}>{opSelect(r.bomOperationSeq, (v) => u({ bomOperationSeq: v }), !!compErr(r.id).bomOperationSeq)}</Cell> },
    {
      id: "wh",
      header: C.issueWarehouseId,
      width: "10rem",
      hidden: phantom,
      cell: (r) => r.issueWarehouseId,
      edit: (r, _i, u) => (
        <Cell error={compErr(r.id).issueWarehouseId}>
          <WarehouseSelect value={r.issueWarehouseId} onChange={(v) => u({ issueWarehouseId: v })} clearable placeholder={L.defaultWarehouse} className="h-7" />
        </Cell>
      ),
    },
    {
      id: "method",
      header: C.issueMethod,
      width: "9rem",
      cell: (r) => L.issueMethods[r.issueMethod],
      edit: (r, _i, u) => <SearchableSelect value={r.issueMethod} onChange={(v) => v && u({ issueMethod: v as BomComponent["issueMethod"] })} options={enumOptions(L.issueMethods)} className="h-7" />,
    },
    {
      id: "subs",
      header: C.substitutes,
      hideable: false,
      cell: (r) => r.substitutes.length,
      edit: (r) => (
        <button
          type="button"
          disabled={!r.itemId}
          onClick={() => setSubsFor(r.id)}
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs whitespace-nowrap text-primary hover:bg-primary/5 disabled:text-muted-foreground"
        >
          <Replace className="size-3.5" />
          {r.substitutes.length ? L.substitutesCount(r.substitutes.length) : L.editSubstitutes}
          {subErrCount(r) > 0 && <AlertTriangle className="size-3 text-danger" />}
        </button>
      ),
    },
  ];

  const addComponent = () =>
    set("components", [
      ...draft.components,
      {
        id: lid("bc"),
        seq: (Math.max(0, ...draft.components.map((c) => c.seq)) || 0) + 10,
        itemId: "",
        qty: 1,
        uomId: "",
        isFixedQty: false,
        scrapPct: 0,
        bomOperationSeq: null,
        issueWarehouseId: null,
        issueMethod: "backflush",
        substitutionStrategy: "manual",
        substitutes: [],
      },
    ]);

  // ---- Operations -------------------------------------------------------
  const O = L.op;
  const opErr = (id: string) => errors.operations[id] ?? {};
  const operationCols: LineColumn<BomOperation>[] = [
    {
      id: "seq",
      header: O.seq,
      width: "5rem",
      cell: (r) => r.seq,
      edit: (r, _i, u) => (
        <Cell error={opErr(r.id).seq}>
          <NumberInput value={r.seq} onChange={(v) => u({ seq: v ?? 0 })} decimals={0} invalid={!!opErr(r.id).seq} className="h-7" />
        </Cell>
      ),
    },
    {
      id: "name",
      header: O.name,
      required: true,
      width: "11rem",
      cell: (r) => r.name,
      edit: (r, _i, u) => (
        <Cell error={opErr(r.id).name}>
          <CellInput value={r.name} onChange={(e) => u({ name: e.target.value })} invalid={!!opErr(r.id).name} />
        </Cell>
      ),
    },
    {
      id: "wc",
      header: O.workCenterId,
      required: true,
      width: "11rem",
      cell: (r) => r.workCenterId,
      edit: (r, _i, u) => (
        <Cell error={opErr(r.id).workCenterId}>
          <WorkCenterSelect value={r.workCenterId || null} onChange={(v) => u({ workCenterId: v ?? "" })} invalid={!!opErr(r.id).workCenterId} className="h-7" />
        </Cell>
      ),
    },
    { id: "run", header: O.runMinutes, width: "6rem", align: "end", cell: (r) => r.runMinutes, edit: (r, _i, u) => <Cell error={opErr(r.id).runMinutes}><NumberInput value={r.runMinutes} onChange={(v) => u({ runMinutes: v as number })} decimals={2} className="h-7" /></Cell> },
    {
      id: "workers",
      header: O.workers,
      width: "6rem",
      align: "end",
      cell: (r) => r.workers ?? "—",
      edit: (r, _i, u) => (
        <Cell error={opErr(r.id).workers}>
          <NumberInput value={r.workers} onChange={(v) => u({ workers: v })} decimals={0} placeholder={L.workersFromCenter(state.workCenters.find((w) => w.id === r.workCenterId)?.defaultWorkers ?? null)} className="h-7" />
        </Cell>
      ),
    },
    {
      id: "machine",
      header: O.machineMinutes,
      width: "8rem",
      cell: (r) => (r.usesMachine ? r.machineMinutes : "—"),
      edit: (r, _i, u) => (
        <div className="flex items-center gap-1.5">
          <Switch size="sm" checked={r.usesMachine} onCheckedChange={(v) => u({ usesMachine: v, machineMinutes: v ? r.machineMinutes : 0 })} />
          {r.usesMachine && <NumberInput value={r.machineMinutes} onChange={(v) => u({ machineMinutes: v as number })} decimals={2} className="h-7 flex-1" />}
        </div>
      ),
    },
    { id: "wait", header: O.waitMinutes, width: "6rem", align: "end", cell: (r) => r.waitMinutes, edit: (r, _i, u) => <NumberInput value={r.waitMinutes} onChange={(v) => u({ waitMinutes: v as number })} decimals={2} className="h-7" /> },
    { id: "form", header: O.qualityFormId, width: "10rem", cell: (r) => r.qualityFormId, edit: (r, _i, u) => <QualityFormSelect value={r.qualityFormId} onChange={(v) => u({ qualityFormId: v })} clearable className="h-7" /> },
  ];

  const addFromTemplate = () => {
    const t = state.operations.find((o) => o.id === template);
    if (!t) return;
    const op = operationFromTemplate(t, draft.operations, lid("bop"));
    set("operations", [...draft.operations, op]);
    if (!t.defaultWorkCenterId && op.workCenterId) toast.info(L.suggestedCenter);
    setPickOp(false);
    setTemplate(null);
  };
  const addBlankOperation = () => {
    const last = [...draft.operations].sort((a, b) => a.seq - b.seq).at(-1);
    set("operations", [
      ...draft.operations,
      { id: lid("bop"), seq: last ? last.seq + 10 : 10, operationId: null, name: "", workCenterId: last?.workCenterId ?? "", runMinutes: 0, workers: null, waitMinutes: 0, usesMachine: false, machineMinutes: 0, instructions: "", qualityFormId: null },
    ]);
  };

  // ---- By-products ------------------------------------------------------
  const B = L.bp;
  const bpErr = (id: string) => errors.byProducts[id] ?? {};
  const byProductCols: LineColumn<BomByProduct>[] = [
    {
      id: "item",
      header: B.itemId,
      required: true,
      width: "15rem",
      cell: (r) => lk.items.get(r.itemId)?.name,
      edit: (r, _i, u) => (
        <Cell error={bpErr(r.id).itemId}>
          <ItemSelect value={r.itemId || null} onChange={(v) => u({ itemId: v ?? "", uomId: v ? (lk.items.get(v)?.baseUomId ?? "") : "" })} invalid={!!bpErr(r.id).itemId} className="h-7" />
        </Cell>
      ),
    },
    { id: "qty", header: B.qty, width: "7rem", align: "end", cell: (r) => r.qty, edit: (r, _i, u) => <Cell error={bpErr(r.id).qty}><NumberInput value={r.qty} onChange={(v) => u({ qty: v as number })} decimals={4} invalid={!!bpErr(r.id).qty} className="h-7" /></Cell> },
    { id: "uom", header: B.uomId, width: "7rem", cell: (r) => r.uomId, edit: (r, _i, u) => <Cell error={bpErr(r.id).uomId}><SearchableSelect value={r.uomId || null} onChange={(v) => u({ uomId: v ?? "" })} options={uomOptions(lk.items.get(r.itemId))} className="h-7" /></Cell> },
    { id: "op", header: B.bomOperationSeq, cell: (r) => r.bomOperationSeq ?? "—", edit: (r, _i, u) => <Cell error={bpErr(r.id).bomOperationSeq}>{opSelect(r.bomOperationSeq, (v) => u({ bomOperationSeq: v }))}</Cell> },
    {
      id: "share",
      header: B.costSharePct,
      width: "7rem",
      align: "end",
      cell: (r) => r.costSharePct,
      sum: (r) => r.costSharePct,
      sumFormat: (n) => <span className={n > 100 ? "text-danger" : undefined}>{n}%</span>,
      edit: (r, _i, u) => <Cell error={bpErr(r.id).costSharePct}><NumberInput value={r.costSharePct} onChange={(v) => u({ costSharePct: v as number })} decimals={2} invalid={!!bpErr(r.id).costSharePct} className="h-7" /></Cell>,
    },
  ];

  // ---- Substitutes modal --------------------------------------------------
  const subComp = draft.components.find((c) => c.id === subsFor);
  const updateComp = (id: string, patch: Partial<BomComponent>) => set("components", draft.components.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const S = L.sub;
  const subCols: LineColumn<BomSubstitute>[] = subComp
    ? [
        { id: "priority", header: S.priority, width: "5rem", cell: (r) => r.priority, edit: (r, i, u) => <Cell error={errors.substitutes[`${subComp.id}:${i}`]?.priority}><NumberInput value={r.priority} onChange={(v) => u({ priority: v ?? 0 })} decimals={0} className="h-7" /></Cell> },
        {
          id: "item",
          header: S.itemId,
          required: true,
          width: "14rem",
          cell: (r) => lk.items.get(r.itemId)?.name,
          edit: (r, i, u) => (
            <Cell error={errors.substitutes[`${subComp.id}:${i}`]?.itemId}>
              <ItemSelect value={r.itemId || null} onChange={(v) => u({ itemId: v ?? "", uomId: v ? (lk.items.get(v)?.baseUomId ?? "") : "" })} invalid={!!errors.substitutes[`${subComp.id}:${i}`]?.itemId} className="h-7" />
            </Cell>
          ),
        },
        {
          id: "qty",
          header: S.equivalentQty,
          width: "7rem",
          align: "end",
          cell: (r) => r.equivalentQty,
          edit: (r, i, u) => <Cell error={errors.substitutes[`${subComp.id}:${i}`]?.equivalentQty}><NumberInput value={r.equivalentQty} onChange={(v) => u({ equivalentQty: v as number })} decimals={4} className="h-7" /></Cell>,
        },
        { id: "uom", header: S.uomId, width: "6rem", cell: (r) => r.uomId, edit: (r, i, u) => <Cell error={errors.substitutes[`${subComp.id}:${i}`]?.uomId}><SearchableSelect value={r.uomId || null} onChange={(v) => u({ uomId: v ?? "" })} options={uomOptions(lk.items.get(r.itemId))} className="h-7" /></Cell> },
        { id: "notes", header: S.notes, cell: (r) => r.notes, edit: (r, _i, u) => <CellInput value={r.notes} onChange={(e) => u({ notes: e.target.value })} /> },
      ]
    : [];

  const generalErrors = errors.general;

  return (
    <DocumentLayout
      title={isNew ? L.new : draft.name || original?.name}
      crumbs={isNew ? [{ label: L.new }] : [{ label: `${original!.code} · v${original!.version}`, href: `/manufacturing/boms/${original!.id}` }, { label: labels.common.edit }]}
      status={<BomStatusBadge status={draft.status} />}
      subtitle={draft.code && <span className="font-mono" dir="ltr">{draft.code} · v{draft.version}</span>}
      summary={[
        { label: L.short.components, value: draft.components.length },
        { label: L.short.operations, value: draft.operations.length },
      ]}
      closeHref={original ? `/manufacturing/boms/${original.id}` : "/manufacturing/boms"}
      primary={{ key: "save", label: labels.common.save, icon: Save, onClick: onSave, disabledReason: !allowed ? labels.common.notAllowed : locked ? BOM_MSG.notDraft : null }}
      banner={
        locked ? (
          <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">{L.lockedActive}</div>
        ) : !allowed ? (
          <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">{labels.common.notAllowed}</div>
        ) : generalErrors.length ? (
          <div className="space-y-1 rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger" role="alert">
            {generalErrors.map((g) => (
              <div key={g} className="flex items-center gap-2">
                <AlertTriangle className="size-4 shrink-0" />
                {g}
              </div>
            ))}
          </div>
        ) : undefined
      }
      header={
        <div className="space-y-4">
          <FieldGrid>
            <FormField label={F.productItemId} required error={H.productItemId}>
              <ItemSelect
                value={draft.productItemId || null}
                onChange={onProduct}
                filter={(i) => (phantom ? true : i.category === "finished" || i.category === "semi")}
                disabled={ro || (!isNew && !!original?.sourceBomId)}
                invalid={!!H.productItemId}
              />
            </FormField>
            <FormField label={F.code} required error={H.code} htmlFor="bom-code">
              <Input id="bom-code" dir="ltr" className="text-end font-mono" maxLength={50} value={draft.code} disabled={ro} aria-invalid={!!H.code || undefined} onChange={(e) => set("code", e.target.value)} />
            </FormField>
            <FormField label={F.name} required error={H.name} htmlFor="bom-name">
              <Input id="bom-name" maxLength={200} value={draft.name} disabled={ro} aria-invalid={!!H.name || undefined} onChange={(e) => set("name", e.target.value)} />
            </FormField>
            <FormField label={F.type} required hint={L.typeHints[draft.type]}>
              <SearchableSelect value={draft.type} onChange={onType} options={enumOptions(L.types)} disabled={ro} />
            </FormField>
            <FormField label={F.baseQty} required error={H.baseQty}>
              <NumberInput value={draft.baseQty} onChange={(v) => set("baseQty", v as number)} decimals={4} disabled={ro} invalid={!!H.baseQty} />
            </FormField>
            <FormField label={F.uomId} required error={H.uomId}>
              <SearchableSelect value={draft.uomId || null} onChange={(v) => set("uomId", v ?? "")} options={uomOptions(product)} disabled={ro || !product} invalid={!!H.uomId} />
            </FormField>
            <ReadField label={F.version}>v{draft.version}</ReadField>
            <ReadField label={F.organizationId}>{lk.organizationName}</ReadField>
          </FieldGrid>

          {!phantom && (
            <Section title={L.tabs.rules} className="bg-surface/40">
              <FieldGrid>
                <FormField label={F.consumptionPolicy} hint={L.policyHints[draft.consumptionPolicy]}>
                  <SearchableSelect
                    value={draft.consumptionPolicy}
                    onChange={(v) => v && setDraft((d) => ({ ...d, consumptionPolicy: v as BomDraft["consumptionPolicy"], issueTolerancePct: v === "flexible" ? 0 : d.issueTolerancePct }))}
                    options={enumOptions(L.policies)}
                    disabled={ro}
                  />
                </FormField>
                <FormField label={F.issueTolerancePct} error={H.issueTolerancePct} hint={L.toleranceStrictOnly}>
                  <NumberInput value={draft.issueTolerancePct} onChange={(v) => set("issueTolerancePct", v as number)} decimals={2} disabled={ro || draft.consumptionPolicy !== "strict"} invalid={!!H.issueTolerancePct} />
                </FormField>
                <FormField label={F.overproductionPct} error={H.overproductionPct}>
                  <NumberInput value={draft.overproductionPct} onChange={(v) => set("overproductionPct", v as number)} decimals={2} disabled={ro} invalid={!!H.overproductionPct} />
                </FormField>
                <FormField label={F.readiness}>
                  <SearchableSelect value={draft.readiness} onChange={(v) => v && set("readiness", v as BomDraft["readiness"])} options={enumOptions(L.readiness)} disabled={ro} />
                </FormField>
                <FormField label={F.productScrapPct} error={H.productScrapPct}>
                  <NumberInput value={draft.productScrapPct} onChange={(v) => set("productScrapPct", v as number)} decimals={2} disabled={ro} invalid={!!H.productScrapPct} />
                </FormField>
                <FormField label={F.receiptWarehouseId} error={H.receiptWarehouseId}>
                  <WarehouseSelect value={draft.receiptWarehouseId} onChange={(v) => set("receiptWarehouseId", v)} clearable placeholder={L.noReceiptWarehouse} disabled={ro} />
                </FormField>
              </FieldGrid>
            </Section>
          )}
        </div>
      }
      tabs={[
        {
          key: "components",
          label: L.tabs.components,
          icon: Boxes,
          badge: <TabCount n={draft.components.length} />,
          content: (
            <LinesGrid
              rows={draft.components}
              columns={componentCols}
              getRowId={(r) => r.id}
              onChange={(rows) => set("components", rows)}
              onAdd={addComponent}
              readOnly={ro}
              numbered={false}
            />
          ),
        },
        {
          key: "operations",
          label: L.tabs.operations,
          icon: ListOrdered,
          badge: <TabCount n={draft.operations.length} />,
          content: phantom ? (
            <p className="p-4 text-sm text-muted-foreground">{L.phantomNoOps}</p>
          ) : (
            <div>
              <LinesGrid rows={draft.operations} columns={operationCols} getRowId={(r) => r.id} onChange={(rows) => set("operations", rows)} readOnly={ro} numbered={false} />
              {!ro && (
                <div className="flex items-center gap-4 px-3 py-2.5 text-xs">
                  <button type="button" onClick={() => setPickOp(true)} className="inline-flex items-center gap-1 text-primary hover:underline">
                    <Plus className="size-3.5" />
                    {L.addOperation}
                  </button>
                  <button type="button" onClick={addBlankOperation} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                    <Plus className="size-3.5" />
                    {L.addOperationBlank}
                  </button>
                </div>
              )}
            </div>
          ),
        },
        {
          key: "byProducts",
          label: L.tabs.byProducts,
          icon: Recycle,
          badge: <TabCount n={draft.byProducts.length} />,
          content: phantom ? (
            <p className="p-4 text-sm text-muted-foreground">{L.phantomNoOps}</p>
          ) : (
            <LinesGrid
              rows={draft.byProducts}
              columns={byProductCols}
              getRowId={(r) => r.id}
              onChange={(rows) => set("byProducts", rows)}
              onAdd={() => set("byProducts", [...draft.byProducts, { id: lid("bbp"), itemId: "", qty: 1, uomId: "", bomOperationSeq: null, costSharePct: 0 }])}
              readOnly={ro}
              numbered={false}
              showTotals
            />
          ),
        },
        {
          key: "notes",
          label: L.tabs.notes,
          icon: FileText,
          badge: <TabCount n={draft.attachments.length} />,
          content: (
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              <NotesEditor value={draft.notes} onChange={(v) => set("notes", v)} readOnly={ro} label={F.notes} />
              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground/80">{F.attachments}</div>
                <Attachments value={draft.attachments} onChange={(v) => set("attachments", v)} readOnly={ro} userName={userName} />
              </div>
            </div>
          ),
        },
      ]}
    >
      <Modal
        open={!!subComp}
        onOpenChange={(o) => !o && setSubsFor(null)}
        size="xl"
        title={subComp ? L.substitutesTitle(lk.items.get(subComp.itemId)?.name ?? "") : ""}
        footer={<Button onClick={() => setSubsFor(null)}>{labels.common.done}</Button>}
      >
        {subComp && (
          <div className="space-y-3">
            <FormField label={C.substitutionStrategy}>
              <SearchableSelect
                value={subComp.substitutionStrategy}
                onChange={(v) => v && updateComp(subComp.id, { substitutionStrategy: v as BomComponent["substitutionStrategy"] })}
                options={enumOptions(L.strategies)}
                disabled={ro}
                className="max-w-64"
              />
            </FormField>
            <div className="rounded-lg border">
              <LinesGrid
                rows={subComp.substitutes}
                columns={subCols}
                getRowId={(_r, i) => `${subComp.id}-${i}`}
                onChange={(rows) => updateComp(subComp.id, { substitutes: rows })}
                onAdd={() =>
                  updateComp(subComp.id, {
                    substitutes: [...subComp.substitutes, { itemId: "", equivalentQty: 1, uomId: "", priority: (Math.max(0, ...subComp.substitutes.map((s) => s.priority)) || 0) + 1, notes: "" }],
                  })
                }
                readOnly={ro}
                numbered={false}
              />
            </div>
            <p className="text-xs text-muted-foreground">{S.perOne(lk.uoms.get(subComp.uomId)?.name ?? "")}</p>
          </div>
        )}
      </Modal>
      <Modal
        open={pickOp}
        onOpenChange={setPickOp}
        title={L.addOperation}
        footer={
          <>
            <Button variant="outline" onClick={() => setPickOp(false)}>
              {labels.common.cancel}
            </Button>
            <Button disabled={!template} onClick={addFromTemplate}>
              {labels.common.add}
            </Button>
          </>
        }
      >
        <FormField label={L.pickTemplate} hint={labels.operations.templateNote}>
          <OperationSelect value={template} onChange={setTemplate} />
        </FormField>
      </Modal>
    </DocumentLayout>
  );
}
