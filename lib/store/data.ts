"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";
import { apiGet } from "@/lib/api-client";
import { diffChanges } from "@/lib/audit";
import { CURRENT_YEAR, nowIso, TODAY } from "@/lib/clock";
import { cancelOrder as engineCancel, type CancelResult, type OrderDraft } from "@/lib/engine/orders";
import { createSubOrder as engineSubOrder, emptyOrder, releaseOrder as engineRelease, type ReleaseContext, type ReleaseMeta } from "@/lib/engine/release";
import { reserveAgain as engineReserveAgain, unreserveOrder as engineUnreserve, type ReservationMove } from "@/lib/engine/reservation";
import {
  correctIssue as engineCorrectIssue,
  correctReceipt as engineCorrectReceipt,
  postIssue as enginePostIssue,
  postOtherReceipt as enginePostOther,
  postReceipt as enginePostReceipt,
  postReturn as enginePostReturn,
  type IssueDraft,
  type OtherReceiptDraft,
  type PostResult,
  type ReceiptDraft,
  type ReturnDraft,
  type StockContext,
  type StockMeta,
  type StockWorld,
} from "@/lib/engine/stock-docs";
import {
  completeOrder as engineComplete,
  correctConfirmation as engineCorrectConfirmation,
  postConfirmation as enginePostConfirmation,
  type CompleteOptions,
  type ConfContext,
  type ConfirmationDraft,
  type ConfWorld,
} from "@/lib/engine/confirmation";
import { cloneLines, nextVersion, type BomDraft } from "@/lib/engine/boms";
import type { OperationDraft } from "@/lib/engine/operations";
import { RATE_FIELDS, type WorkCenterDraft } from "@/lib/engine/work-centers";
import { labels } from "@/lib/i18n/labels";
import { maxSequence, nextDocNumber, type Counters, type DocKind } from "@/lib/numbering";
import type { AuditChange, AuditEntry } from "@/lib/types/common";
import type { Attachment } from "@/lib/types/common";
import type { Bom, ManufacturingSettings, Operation, OperationConfirmation, OverheadRate, ProductionOrder, ProductionOrderClosing, WorkCenter } from "@/lib/types/manufacturing";
import { closeOrder as engineClose, reopenOrder as engineReopen, type ClosingContext, type ClosingWorld } from "@/lib/engine/closing";
import type { Batch, CostLayer, GoodsIssue, GoodsReceipt, InventoryBalance } from "@/lib/types/inventory";
import type { OverheadRateDraft } from "@/lib/engine/overhead";
import type { Item, ReferenceData } from "@/lib/types/reference";
import { useSession } from "./session";

export type LoadStatus = "idle" | "loading" | "ready" | "error";

type NewAudit = Omit<AuditEntry, "id" | "at" | "userId" | "userName" | "role"> & { at?: string };

/**
 * The mock database in the browser.
 * Seeded from the mock API, persisted to localStorage, reset on demand.
 * Module slices are added as each module is built; every mutation goes through
 * an action that logs an audit entry.
 */
export interface DataState {
  status: LoadStatus;
  reference: ReferenceData | null;
  counters: Counters;
  audit: AuditEntry[];
  workCenters: WorkCenter[];
  operations: Operation[];
  boms: Bom[];
  overheadRates: OverheadRate[];
  settings: ManufacturingSettings | null;
  productionOrders: ProductionOrder[];
  balances: InventoryBalance[];
  batches: Batch[];
  costLayers: CostLayer[];
  goodsIssues: GoodsIssue[];
  goodsReceipts: GoodsReceipt[];
  confirmations: OperationConfirmation[];
  closings: ProductionOrderClosing[];

  load: () => Promise<void>;
  reset: () => Promise<void>;
  /** Reserve the next document number of a kind (e.g. MO-2026-000015). */
  nextNumber: (kind: DocKind) => string;
  logAudit: (e: NewAudit) => void;

  // Work centers
  saveWorkCenter: (draft: WorkCenterDraft) => string;
  setWorkCenterActive: (id: string, active: boolean) => void;
  deleteWorkCenter: (id: string) => void;

  // Operations (templates)
  saveOperation: (draft: OperationDraft) => string;
  setOperationActive: (id: string, active: boolean) => void;
  deleteOperation: (id: string) => void;

  // BOMs
  saveBom: (draft: BomDraft) => string;
  activateBom: (id: string) => void;
  archiveBom: (id: string) => void;
  setBomDefault: (id: string) => void;
  newBomVersion: (id: string) => string;
  copyBom: (id: string, productItemId: string) => string;
  updateStandardCost: (bomId: string, itemId: string, cost: number) => void;
  deleteBom: (id: string) => void;

  // Overhead rates & settings
  saveOverheadRate: (draft: OverheadRateDraft) => string;
  setOverheadRateActive: (id: string, active: boolean) => void;
  deleteOverheadRate: (id: string) => void;
  saveSettings: (next: ManufacturingSettings) => void;

  // Production orders
  saveOrder: (draft: OrderDraft) => string;
  deleteOrder: (id: string) => void;
  /** Returns the ids of the sub-orders created */
  releaseProductionOrder: (id: string, subQtys: Record<string, number>) => string[];
  cancelProductionOrder: (id: string) => CancelResult;
  unreserveProductionOrder: (id: string) => ReservationMove[];
  reserveProductionOrder: (id: string) => void;
  createShortageSubOrder: (orderId: string, lineId: string, qty: number) => string[];

  // Inventory documents — throw StockError with the broken rules; nothing changes then.
  postGoodsIssue: (draft: IssueDraft) => StockActionResult;
  postProductionReceipt: (draft: ReceiptDraft) => StockActionResult;
  postComponentReturn: (draft: ReturnDraft) => StockActionResult;
  postOtherReceipt: (draft: OtherReceiptDraft) => StockActionResult;
  correctGoodsIssue: (id: string) => StockActionResult;
  correctGoodsReceipt: (id: string) => StockActionResult;

  // Operation confirmations — same contract as the stock documents.
  postConfirmation: (draft: ConfirmationDraft) => StockActionResult;
  correctConfirmation: (id: string) => StockActionResult;
  /** FC-1: issue, final confirmations and receipt as separate documents; returns their numbers */
  completeProductionOrder: (orderId: string, opts: CompleteOptions) => StockActionResult;

  // Closing (spec-closing) — same contract; reopen = correction of the closing document.
  closeProductionOrder: (orderId: string, date: string, notes?: string) => StockActionResult;
  reopenProductionOrder: (closingId: string, notes?: string) => StockActionResult;
}

/** Plain result of a stock document action (no immer drafts leave the store). */
export interface StockActionResult {
  id: string;
  number: string;
  warnings: string[];
  /** Automatic reservations it caused (positive) or took back (negative) */
  moves: ReservationMove[];
  /** Numbers of the documents posted with it (backflush, corrected backflush) */
  related: string[];
}

type DataSet = (fn: (s: DataState) => void) => void;

/**
 * Runs a stock-document engine call on the drafts: numbers from the store counters, an audit entry for
 * the document and for each related document, and a plain result. An engine error leaves the state as it was.
 */
type DocEntity = "goodsIssue" | "goodsReceipt" | "confirmation" | "closing";
type AnyDoc = GoodsIssue | GoodsReceipt | OperationConfirmation | ProductionOrderClosing;

function docOf(s: DataState, id: string): { entity: DocEntity; doc: AnyDoc } | null {
  const g = s.goodsIssues.find((x) => x.id === id);
  if (g) return { entity: "goodsIssue", doc: g };
  const r = s.goodsReceipts.find((x) => x.id === id);
  if (r) return { entity: "goodsReceipt", doc: r };
  const c = s.confirmations.find((x) => x.id === id);
  if (c) return { entity: "confirmation", doc: c };
  const k = s.closings.find((x) => x.id === id);
  return k ? { entity: "closing", doc: k } : null;
}

function runStock(
  set: DataSet,
  call: (w: ClosingWorld, c: ClosingContext, m: StockMeta) => PostResult<AnyDoc>,
  entity: DocEntity,
  date: string,
): StockActionResult {
  const now = nowIso();
  const user = useSession.getState().user;
  let out: StockActionResult | null = null;
  set((s) => {
    const meta: StockMeta = {
      date,
      at: now,
      by: user.name,
      newId: (p) => uid(p),
      nextNumber: (kind) => {
        const r = nextDocNumber(s.counters, kind, CURRENT_YEAR);
        s.counters = r.counters;
        return r.number;
      },
    };
    const res = call(closingWorldOf(s), closingContextOf(s), meta);
    const numberOf = (id: string) => docOf(s, id)?.doc.number ?? id;
    const orderNo = res.doc.productionOrderId ? s.productionOrders.find((o) => o.id === res.doc.productionOrderId)?.number : undefined;
    const log = (kind: DocEntity, doc: AnyDoc) =>
      s.audit.push(auditEntry({ entity: kind, entityId: doc.id, action: doc.isCorrection ? "correct" : "post", label: doc.isCorrection ? INV_LABELS.audit.correct : INV_LABELS.audit.post[kind], details: [doc.number, orderNo].filter(Boolean).join(" · "), at: now }));
    if (res.doc.id) log(entity, res.doc);
    for (const id of res.related) {
      const d = docOf(s, id);
      if (d) log(d.entity, d.doc);
    }
    out = { id: res.doc.id, number: res.doc.number, warnings: [...res.warnings], moves: res.moves.map((m) => ({ ...m })), related: res.related.map(numberOf) };
  });
  return out!;
}

let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function auditEntry(e: NewAudit): AuditEntry {
  const user = useSession.getState().user;
  return { ...e, id: uid("aud"), at: e.at ?? nowIso(), userId: user.id, userName: user.name, role: user.role };
}

const WC_LABELS = labels.workCenters;
const OP_LABELS = labels.operations;
const BOM_LABELS = labels.boms;
const OH_LABELS = labels.overheadRates;
const SETTINGS_LABELS = labels.mfgSettings;
const PO_LABELS = labels.productionOrders;
const PO_DIFF_LABELS: Partial<Record<keyof ProductionOrder, string>> = {
  productItemId: PO_LABELS.fields.product,
  bomId: PO_LABELS.fields.bom,
  qty: PO_LABELS.fields.qty,
  uomId: PO_LABELS.fields.uom,
  plannedStart: PO_LABELS.fields.plannedStart,
  plannedEnd: PO_LABELS.fields.plannedEnd,
  priority: PO_LABELS.fields.priority,
  receiptWarehouseId: PO_LABELS.fields.receiptWarehouse,
  source: PO_LABELS.fields.source,
  salesOrderRef: PO_LABELS.fields.salesOrderRef,
  notes: PO_LABELS.fields.notes,
};

/** The stock world over the store's arrays (inside set: the immer drafts themselves). */
function stockWorldOf(s: DataState): StockWorld {
  return { orders: s.productionOrders, balances: s.balances, batches: s.batches, layers: s.costLayers, issues: s.goodsIssues, receipts: s.goodsReceipts };
}

function stockContextOf(s: DataState): StockContext {
  return { items: s.reference!.items, uoms: s.reference!.uoms, warehouses: s.reference!.warehouses, boms: s.boms, settings: s.settings! };
}

function confWorldOf(s: DataState): ConfWorld {
  return { ...stockWorldOf(s), confirmations: s.confirmations };
}

function confContextOf(s: DataState): ConfContext {
  return { ...stockContextOf(s), workCenters: s.workCenters, employees: s.reference!.employees, qualityForms: s.reference!.qualityForms, periods: s.reference!.periods };
}

function closingWorldOf(s: DataState): ClosingWorld {
  return { ...confWorldOf(s), closings: s.closings };
}

function closingContextOf(s: DataState): ClosingContext {
  return { ...confContextOf(s), rates: s.overheadRates, sales: s.reference!.sales ?? [], organizationId: s.reference!.organization.id, defaultCostCenterId: s.reference!.organization.defaultCostCenterId };
}

const INV_LABELS = labels.inventory;

/** The engine context from the store state (inside set: immer drafts are read as plain data). */
function releaseContextOf(s: Pick<DataState, "boms" | "reference" | "workCenters" | "overheadRates" | "settings" | "balances">): ReleaseContext {
  return {
    boms: s.boms,
    items: s.reference!.items,
    uoms: s.reference!.uoms,
    workCenters: s.workCenters,
    rates: s.overheadRates,
    settings: s.settings!,
    balances: s.balances,
    organizationId: s.reference!.organization.id,
  };
}

/** Header fields diffed field by field; lines are summarised by bomLineChanges. */
const BOM_DIFF_LABELS: Partial<Record<keyof Bom, string>> = Object.fromEntries(
  Object.entries(BOM_LABELS.fields).filter(([k]) => !["notes", "attachments", "status", "isDefault", "activatedBy", "activatedAt", "version"].includes(k)),
);

const plain = (v: unknown): string | number | null => (typeof v === "boolean" ? (v ? labels.common.yes : labels.common.no) : (v as string | number | null));

/** Per-line changes for the audit trail ("سكر — الكمية: 1.5 → 1.2", added/removed lines). */
function bomLineChanges(a: Bom, b: Bom, items: Item[]): AuditChange[] {
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const out: AuditChange[] = [];
  const C = BOM_LABELS.comp;
  const byItemA = new Map(a.components.map((c) => [c.id, c]));
  const idsB = new Set(b.components.map((c) => c.id));
  for (const c of b.components) {
    const old = byItemA.get(c.id);
    if (!old) {
      out.push({ field: `${BOM_LABELS.tabs.components}: ${name(c.itemId)}`, from: null, to: `${c.qty}` });
      continue;
    }
    for (const k of ["itemId", "qty", "scrapPct", "isFixedQty", "bomOperationSeq", "issueMethod", "issueWarehouseId"] as const)
      if (JSON.stringify(old[k]) !== JSON.stringify(c[k]))
        out.push({ field: `${name(c.itemId)} — ${C[k]}`, from: k === "itemId" ? name(old.itemId) : plain(old[k]), to: k === "itemId" ? name(c.itemId) : plain(c[k]) });
    if (JSON.stringify(old.substitutes) !== JSON.stringify(c.substitutes) || old.substitutionStrategy !== c.substitutionStrategy)
      out.push({ field: `${name(c.itemId)} — ${C.substitutes}`, from: old.substitutes.length, to: c.substitutes.length });
  }
  for (const c of a.components) if (!idsB.has(c.id)) out.push({ field: `${BOM_LABELS.tabs.components}: ${name(c.itemId)}`, from: `${c.qty}`, to: null });
  if (JSON.stringify(a.operations) !== JSON.stringify(b.operations)) out.push({ field: BOM_LABELS.tabs.operations, from: a.operations.length, to: b.operations.length });
  if (JSON.stringify(a.byProducts) !== JSON.stringify(b.byProducts)) out.push({ field: BOM_LABELS.tabs.byProducts, from: a.byProducts.length, to: b.byProducts.length });
  if (a.notes !== b.notes) out.push({ field: BOM_LABELS.fields.notes, from: null, to: "عُدّلت" });
  if (JSON.stringify(a.attachments) !== JSON.stringify(b.attachments)) out.push({ field: BOM_LABELS.fields.attachments, from: a.attachments.length, to: b.attachments.length });
  return out;
}

/** Field labels for field-level diffs (rich text and attachments are summarised separately). */
const OP_DIFF_LABELS: Partial<Record<keyof Operation, string>> = Object.fromEntries(
  Object.entries(OP_LABELS.fields).filter(([k]) => k !== "instructions" && k !== "attachments"),
);

/** Object URLs die with the page; persisted attachments keep metadata only. */
const stripBlobUrls = (list: Attachment[]) => list.map((a) => (a.url?.startsWith("blob:") ? { ...a, url: undefined } : a));

export const useData = create<DataState>()(
  persist(
    immer((set, get) => ({
      status: "idle",
      reference: null,
      counters: {},
      audit: [],
      workCenters: [],
      operations: [],
      boms: [],
      overheadRates: [],
      settings: null,
      productionOrders: [],
      balances: [],
      batches: [],
      costLayers: [],
      goodsIssues: [],
      goodsReceipts: [],
      confirmations: [],
      closings: [],

      load: async () => {
        if (get().status === "loading") return;
        set((s) => {
          s.status = "loading";
        });
        try {
          const [reference, workCenters, operations, boms, overheadRates, settings, productionOrders, balances, batches, costLayers, goodsIssues, goodsReceipts, confirmations, closings, audit] = await Promise.all([
            apiGet<ReferenceData>("reference"),
            apiGet<WorkCenter[]>("manufacturing/work-centers"),
            apiGet<Operation[]>("manufacturing/operations"),
            apiGet<Bom[]>("manufacturing/boms"),
            apiGet<OverheadRate[]>("manufacturing/overhead-rates"),
            apiGet<ManufacturingSettings>("manufacturing/settings"),
            apiGet<ProductionOrder[]>("manufacturing/production-orders"),
            apiGet<InventoryBalance[]>("inventory/balances"),
            apiGet<Batch[]>("inventory/batches"),
            apiGet<CostLayer[]>("inventory/cost-layers"),
            apiGet<GoodsIssue[]>("inventory/goods-issues"),
            apiGet<GoodsReceipt[]>("inventory/goods-receipts"),
            apiGet<OperationConfirmation[]>("manufacturing/confirmations"),
            apiGet<ProductionOrderClosing[]>("manufacturing/closings"),
            apiGet<AuditEntry[]>("audit"),
          ]);
          set((s) => {
            s.reference = reference;
            s.workCenters = workCenters;
            s.operations = operations;
            s.boms = boms;
            s.overheadRates = overheadRates;
            s.settings = settings;
            s.productionOrders = productionOrders;
            s.balances = balances;
            s.batches = batches;
            s.costLayers = costLayers;
            s.goodsIssues = goodsIssues;
            s.goodsReceipts = goodsReceipts;
            s.confirmations = confirmations;
            s.closings = closings;
            s.audit = audit;
            const docs = [...goodsIssues, ...goodsReceipts, ...confirmations, ...closings];
            s.counters = {
              productionOrder: maxSequence(productionOrders.map((o) => o.number), "productionOrder"),
              goodsIssue: maxSequence(goodsIssues.map((d) => d.number), "goodsIssue"),
              goodsReceipt: maxSequence(goodsReceipts.map((d) => d.number), "goodsReceipt"),
              confirmation: maxSequence(confirmations.map((d) => d.number), "confirmation"),
              closing: maxSequence(closings.map((d) => d.number), "closing"),
              journal: maxSequence(docs.map((d) => d.journal.number), "journal"),
            };
            s.status = "ready";
          });
        } catch {
          set((s) => {
            s.status = "error";
          });
        }
      },

      reset: async () => {
        set((s) => {
          s.reference = null;
          s.workCenters = [];
          s.operations = [];
          s.boms = [];
          s.overheadRates = [];
          s.settings = null;
          s.productionOrders = [];
          s.balances = [];
          s.batches = [];
          s.costLayers = [];
          s.goodsIssues = [];
          s.goodsReceipts = [];
          s.confirmations = [];
          s.closings = [];
          s.counters = {};
          s.audit = [];
          s.status = "idle";
        });
        await get().load();
      },

      nextNumber: (kind) => {
        const r = nextDocNumber(get().counters, kind, CURRENT_YEAR);
        set((s) => {
          s.counters = r.counters;
        });
        return r.number;
      },

      logAudit: (e) => {
        set((s) => {
          s.audit.push(auditEntry(e));
        });
      },

      // ---- Work centers -------------------------------------------------
      saveWorkCenter: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean = { ...draft, code: draft.code.trim(), name: draft.name.trim() };
        if (!draft.id) {
          const id = uid("wc");
          set((s) => {
            s.workCenters.push({ ...clean, id, createdAt: now, createdBy: user.name, updatedAt: now });
            s.audit.push(auditEntry({ entity: "workCenter", entityId: id, action: "create", label: WC_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().workCenters.find((w) => w.id === draft.id);
        if (!before) return draft.id;
        const after: WorkCenter = { ...before, ...clean, id: before.id, updatedAt: now };
        const changes = diffChanges(before, after, WC_LABELS.fields);
        const changedKeys = (Object.keys(WC_LABELS.fields) as (keyof WorkCenter)[]).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
        );
        const ratesOnly = changedKeys.length > 0 && changedKeys.every((k) => (RATE_FIELDS as readonly string[]).includes(k));
        set((s) => {
          const i = s.workCenters.findIndex((w) => w.id === before.id);
          s.workCenters[i] = after;
          if (changes.length)
            s.audit.push(
              auditEntry({
                entity: "workCenter",
                entityId: before.id,
                action: ratesOnly ? "editRates" : "edit",
                label: ratesOnly ? WC_LABELS.audit.editRates : WC_LABELS.audit.edit,
                changes,
                at: now,
              }),
            );
        });
        return before.id;
      },

      setWorkCenterActive: (id, active) => {
        set((s) => {
          const wc = s.workCenters.find((w) => w.id === id);
          if (!wc || wc.isActive === active) return;
          wc.isActive = active;
          wc.updatedAt = nowIso();
          s.audit.push(
            auditEntry({
              entity: "workCenter",
              entityId: id,
              action: active ? "activate" : "deactivate",
              label: active ? WC_LABELS.audit.activate : WC_LABELS.audit.deactivate,
            }),
          );
        });
      },

      deleteWorkCenter: (id) => {
        set((s) => {
          const wc = s.workCenters.find((w) => w.id === id);
          if (!wc) return;
          s.workCenters = s.workCenters.filter((w) => w.id !== id);
          s.audit.push(auditEntry({ entity: "workCenter", entityId: id, action: "delete", label: WC_LABELS.audit.delete, details: `${wc.code} — ${wc.name}` }));
        });
      },

      // ---- Operations ---------------------------------------------------
      saveOperation: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean: OperationDraft = { ...draft, code: draft.code.trim(), name: draft.name.trim(), machineMinutes: draft.usesMachine ? draft.machineMinutes : 0 };
        if (!draft.id) {
          const id = uid("op");
          set((s) => {
            s.operations.push({ ...clean, id, createdAt: now, createdBy: user.name, updatedAt: now });
            s.audit.push(auditEntry({ entity: "operation", entityId: id, action: "create", label: OP_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().operations.find((o) => o.id === draft.id);
        if (!before) return draft.id;
        const after: Operation = { ...before, ...clean, id: before.id, updatedAt: now };
        const changes = diffChanges(before, after, OP_DIFF_LABELS);
        if (before.instructions !== after.instructions) changes.push({ field: OP_LABELS.fields.instructions, from: null, to: "عُدّلت" });
        if (JSON.stringify(before.attachments) !== JSON.stringify(after.attachments))
          changes.push({ field: OP_LABELS.fields.attachments, from: before.attachments.length, to: after.attachments.length });
        set((s) => {
          const i = s.operations.findIndex((o) => o.id === before.id);
          s.operations[i] = after;
          if (changes.length) s.audit.push(auditEntry({ entity: "operation", entityId: before.id, action: "edit", label: OP_LABELS.audit.edit, changes, at: now }));
        });
        return before.id;
      },

      setOperationActive: (id, active) => {
        set((s) => {
          const op = s.operations.find((o) => o.id === id);
          if (!op || op.isActive === active) return;
          op.isActive = active;
          op.updatedAt = nowIso();
          s.audit.push(
            auditEntry({ entity: "operation", entityId: id, action: active ? "activate" : "deactivate", label: active ? OP_LABELS.audit.activate : OP_LABELS.audit.deactivate }),
          );
        });
      },

      deleteOperation: (id) => {
        set((s) => {
          const op = s.operations.find((o) => o.id === id);
          if (!op) return;
          s.operations = s.operations.filter((o) => o.id !== id);
          s.audit.push(auditEntry({ entity: "operation", entityId: id, action: "delete", label: OP_LABELS.audit.delete, details: `${op.code} — ${op.name}` }));
        });
      },

      // ---- BOMs ---------------------------------------------------------
      saveBom: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean = { ...draft, code: draft.code.trim(), name: draft.name.trim(), issueTolerancePct: draft.consumptionPolicy === "strict" ? draft.issueTolerancePct : 0 };
        if (!draft.id) {
          const id = uid("bom");
          set((s) => {
            s.boms.push({ ...clean, id, status: "draft", isDefault: false, activatedBy: null, activatedAt: null, createdAt: now, createdBy: user.name, updatedAt: now });
            s.audit.push(auditEntry({ entity: "bom", entityId: id, action: "create", label: BOM_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().boms.find((b) => b.id === draft.id);
        if (!before || before.status !== "draft") return draft.id; // BOM-7
        const after: Bom = { ...before, ...clean, id: before.id, status: "draft", updatedAt: now };
        const changes = diffChanges(before, after, BOM_DIFF_LABELS);
        const items = get().reference?.items ?? [];
        changes.push(...bomLineChanges(before, after, items));
        set((s) => {
          const i = s.boms.findIndex((b) => b.id === before.id);
          s.boms[i] = after;
          if (changes.length) s.audit.push(auditEntry({ entity: "bom", entityId: before.id, action: "edit", label: BOM_LABELS.audit.edit, changes, at: now }));
        });
        return before.id;
      },

      activateBom: (id) => {
        const now = nowIso();
        const user = useSession.getState().user;
        set((s) => {
          const b = s.boms.find((x) => x.id === id);
          if (!b || b.status !== "draft") return;
          b.status = "active";
          b.activatedBy = user.name;
          b.activatedAt = now;
          b.updatedAt = now;
          s.audit.push(auditEntry({ entity: "bom", entityId: id, action: "activate", label: BOM_LABELS.audit.activate, at: now }));
          // A new version replaces the version it came from.
          const src = b.sourceBomId ? s.boms.find((x) => x.id === b.sourceBomId && x.status === "active") : undefined;
          if (src) {
            if (src.isDefault) b.isDefault = true;
            src.status = "archived";
            src.isDefault = false;
            src.updatedAt = now;
            s.audit.push(auditEntry({ entity: "bom", entityId: src.id, action: "archive", label: BOM_LABELS.audit.archive, details: BOM_LABELS.audit.autoArchive(b.version), at: now }));
          }
          // BOM-2: the first active BOM of a product becomes its default.
          if (!s.boms.some((x) => x.id !== b.id && x.productItemId === b.productItemId && x.status === "active" && x.isDefault)) b.isDefault = true;
        });
      },

      archiveBom: (id) => {
        set((s) => {
          const b = s.boms.find((x) => x.id === id);
          if (!b || b.status !== "active") return;
          b.status = "archived";
          b.isDefault = false;
          b.updatedAt = nowIso();
          s.audit.push(auditEntry({ entity: "bom", entityId: id, action: "archive", label: BOM_LABELS.audit.archive }));
        });
      },

      setBomDefault: (id) => {
        set((s) => {
          const b = s.boms.find((x) => x.id === id);
          if (!b || b.status !== "active" || b.isDefault) return;
          for (const o of s.boms.filter((x) => x.productItemId === b.productItemId && x.isDefault)) {
            o.isDefault = false;
            s.audit.push(auditEntry({ entity: "bom", entityId: o.id, action: "unsetDefault", label: BOM_LABELS.audit.setDefault, details: BOM_LABELS.audit.unsetDefault(`${b.code} v${b.version}`) }));
          }
          b.isDefault = true;
          b.updatedAt = nowIso();
          s.audit.push(auditEntry({ entity: "bom", entityId: id, action: "setDefault", label: BOM_LABELS.audit.setDefault }));
        });
      },

      newBomVersion: (id) => {
        const src = get().boms.find((b) => b.id === id);
        if (!src) return id;
        const now = nowIso();
        const user = useSession.getState().user;
        const newId = uid("bom");
        const version = nextVersion(get().boms, src.productItemId);
        set((s) => {
          s.boms.push({
            ...structuredClone(src),
            ...cloneLines(src, uid),
            id: newId,
            version,
            status: "draft",
            isDefault: false,
            sourceBomId: src.id,
            activatedBy: null,
            activatedAt: null,
            createdAt: now,
            createdBy: user.name,
            updatedAt: now,
          });
          s.audit.push(auditEntry({ entity: "bom", entityId: newId, action: "create", label: BOM_LABELS.audit.newVersion, details: BOM_LABELS.audit.fromVersion(src.version), at: now }));
        });
        return newId;
      },

      copyBom: (id, productItemId) => {
        const src = get().boms.find((b) => b.id === id);
        const product = get().reference?.items.find((i) => i.id === productItemId);
        if (!src || !product) return id;
        const now = nowIso();
        const user = useSession.getState().user;
        const newId = uid("bom");
        const sameProduct = productItemId === src.productItemId;
        set((s) => {
          s.boms.push({
            ...structuredClone(src),
            ...cloneLines(src, uid),
            id: newId,
            code: sameProduct ? `${src.code}-COPY` : `BOM-${product.code}`,
            name: sameProduct ? src.name : product.name,
            productItemId,
            uomId: sameProduct ? src.uomId : product.baseUomId,
            version: nextVersion(s.boms, productItemId),
            status: "draft",
            isDefault: false,
            sourceBomId: null,
            activatedBy: null,
            activatedAt: null,
            createdAt: now,
            createdBy: user.name,
            updatedAt: now,
          });
          s.audit.push(auditEntry({ entity: "bom", entityId: newId, action: "create", label: BOM_LABELS.audit.copy, details: BOM_LABELS.audit.copyFrom(`${src.code} v${src.version}`), at: now }));
        });
        return newId;
      },

      updateStandardCost: (bomId, itemId, cost) => {
        set((s) => {
          const item = s.reference?.items.find((i) => i.id === itemId);
          if (!item) return;
          const from = item.standardCost ?? null;
          item.standardCost = cost;
          s.audit.push(
            auditEntry({ entity: "bom", entityId: bomId, action: "computeCost", label: BOM_LABELS.audit.computeCost, changes: [{ field: `${item.name} — التكلفة المعيارية`, from, to: cost }] }),
          );
        });
      },

      deleteBom: (id) => {
        set((s) => {
          const b = s.boms.find((x) => x.id === id);
          if (!b || b.status !== "draft") return;
          s.boms = s.boms.filter((x) => x.id !== id);
          s.audit.push(auditEntry({ entity: "bom", entityId: id, action: "delete", label: BOM_LABELS.audit.delete, details: `${b.code} v${b.version} — ${b.name}` }));
        });
      },

      // ---- Overhead rates ----------------------------------------------
      saveOverheadRate: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean = { ...draft, code: draft.code.trim(), name: draft.name.trim(), scopeRefId: draft.scope === "all" ? null : draft.scopeRefId };
        if (!draft.id) {
          const id = uid("oh");
          set((s) => {
            s.overheadRates.push({ ...clean, id, createdAt: now, createdBy: user.name, updatedAt: now });
            s.audit.push(auditEntry({ entity: "overheadRate", entityId: id, action: "create", label: OH_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().overheadRates.find((r) => r.id === draft.id);
        if (!before) return draft.id;
        const after: OverheadRate = { ...before, ...clean, id: before.id, updatedAt: now };
        const changes = diffChanges(before, after, OH_LABELS.fields);
        set((s) => {
          const i = s.overheadRates.findIndex((r) => r.id === before.id);
          s.overheadRates[i] = after;
          if (changes.length) s.audit.push(auditEntry({ entity: "overheadRate", entityId: before.id, action: "edit", label: OH_LABELS.audit.edit, changes, at: now }));
        });
        return before.id;
      },

      setOverheadRateActive: (id, active) => {
        set((s) => {
          const r = s.overheadRates.find((x) => x.id === id);
          if (!r || r.isActive === active) return;
          r.isActive = active;
          r.updatedAt = nowIso();
          s.audit.push(auditEntry({ entity: "overheadRate", entityId: id, action: active ? "activate" : "deactivate", label: active ? OH_LABELS.audit.activate : OH_LABELS.audit.deactivate }));
        });
      },

      deleteOverheadRate: (id) => {
        set((s) => {
          const r = s.overheadRates.find((x) => x.id === id);
          if (!r) return;
          s.overheadRates = s.overheadRates.filter((x) => x.id !== id);
          s.audit.push(auditEntry({ entity: "overheadRate", entityId: id, action: "delete", label: OH_LABELS.audit.delete, details: `${r.code} — ${r.name}` }));
        });
      },

      saveSettings: (next) => {
        const before = get().settings;
        if (!before) return;
        const user = useSession.getState().user;
        const now = nowIso();
        const flat = (x: ManufacturingSettings) => ({ ...x, ...Object.fromEntries(Object.entries(x.variance).map(([k, v]) => [`variance.${k}`, v])) });
        const changes = diffChanges(flat(before), flat(next), SETTINGS_LABELS.fields as Record<string, string>);
        set((s) => {
          s.settings = { ...next, updatedAt: now, updatedBy: user.name };
          if (changes.length) s.audit.push(auditEntry({ entity: "settings", entityId: next.organizationId, action: "edit", label: SETTINGS_LABELS.audit.edit, changes, at: now }));
        });
      },

      // ---- Production orders --------------------------------------------
      saveOrder: (draft) => {
        const now = nowIso();
        const user = useSession.getState().user;
        const clean = { ...draft, salesOrderRef: draft.source === "sales_order" ? draft.salesOrderRef?.trim() || null : null, notes: draft.notes };
        if (!draft.id) {
          const id = uid("po");
          set((s) => {
            const r = nextDocNumber(s.counters, "productionOrder", CURRENT_YEAR);
            s.counters = r.counters;
            const base = emptyOrder(id, r.number, s.reference!.organization.id, { date: TODAY, at: now, by: user.name });
            s.productionOrders.push({ ...base, ...clean, id });
            s.audit.push(auditEntry({ entity: "productionOrder", entityId: id, action: "create", label: PO_LABELS.audit.create, at: now }));
          });
          return id;
        }
        const before = get().productionOrders.find((o) => o.id === draft.id);
        if (!before || before.status !== "draft") return draft.id;
        const after: ProductionOrder = { ...before, ...clean, id: before.id, updatedAt: now };
        const changes = diffChanges(before, after, PO_DIFF_LABELS);
        set((s) => {
          const i = s.productionOrders.findIndex((o) => o.id === before.id);
          s.productionOrders[i] = after;
          if (changes.length) s.audit.push(auditEntry({ entity: "productionOrder", entityId: before.id, action: "edit", label: PO_LABELS.audit.edit, changes, at: now }));
        });
        return before.id;
      },

      deleteOrder: (id) => {
        set((s) => {
          const o = s.productionOrders.find((x) => x.id === id);
          if (!o || o.status !== "draft") return;
          s.productionOrders = s.productionOrders.filter((x) => x.id !== id);
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: id, action: "delete", label: PO_LABELS.audit.delete, details: o.number }));
        });
      },

      releaseProductionOrder: (id, subQtys) => {
        const now = nowIso();
        const user = useSession.getState().user;
        let created: string[] = [];
        set((s) => {
          const ctx = releaseContextOf(s);
          const meta: ReleaseMeta = {
            date: TODAY,
            at: now,
            by: user.name,
            newId: () => uid("po"),
            nextNumber: () => {
              const r = nextDocNumber(s.counters, "productionOrder", CURRENT_YEAR);
              s.counters = r.counters;
              return r.number;
            },
          };
          created = engineRelease(s.productionOrders, id, ctx, meta, subQtys);
          const numbers = created.map((c) => s.productionOrders.find((o) => o.id === c)!.number);
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: id, action: "release", label: PO_LABELS.audit.release, details: numbers.length ? PO_LABELS.subOrdersCreated(numbers.join("، ")) : undefined, at: now }));
          for (const c of created) {
            const parent = s.productionOrders.find((o) => o.id === s.productionOrders.find((x) => x.id === c)!.parentOrderId);
            s.audit.push(auditEntry({ entity: "productionOrder", entityId: c, action: "release", label: PO_LABELS.audit.release, details: PO_LABELS.sub.parentNote(parent?.number ?? ""), at: now }));
          }
        });
        return created;
      },

      cancelProductionOrder: (id) => {
        const now = nowIso();
        let result: CancelResult = { cancelled: [], detached: [] };
        set((s) => {
          result = engineCancel(s.productionOrders, s.balances, id, now);
          const num = s.productionOrders.find((o) => o.id === id)!.number;
          for (const c of result.cancelled)
            s.audit.push(auditEntry({ entity: "productionOrder", entityId: c, action: "cancel", label: PO_LABELS.audit.cancel, details: c === id ? undefined : PO_LABELS.cancelledWithParent(num), at: now }));
          for (const c of result.detached) s.audit.push(auditEntry({ entity: "productionOrder", entityId: c, action: "edit", label: PO_LABELS.detachedAudit(num), at: now }));
        });
        return result;
      },

      unreserveProductionOrder: (id) => {
        const now = nowIso();
        const user = useSession.getState().user;
        let moves: ReservationMove[] = [];
        set((s) => {
          moves = engineUnreserve(s.productionOrders, s.balances, id, { user: user.name, at: now });
          const nums = [...new Set(moves.map((m) => s.productionOrders.find((o) => o.id === m.orderId)!.number))];
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: id, action: "unreserve", label: PO_LABELS.audit.unreserve, details: nums.length ? PO_LABELS.benefited(nums.join("، ")) : undefined, at: now }));
        });
        return moves;
      },

      reserveProductionOrder: (id) => {
        set((s) => {
          engineReserveAgain(s.productionOrders, s.balances, id);
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: id, action: "reserve", label: PO_LABELS.audit.reserve }));
        });
      },

      createShortageSubOrder: (orderId, lineId, qty) => {
        const now = nowIso();
        const user = useSession.getState().user;
        let created: string[] = [];
        set((s) => {
          const ctx = releaseContextOf(s);
          const meta: ReleaseMeta = {
            date: TODAY,
            at: now,
            by: user.name,
            newId: () => uid("po"),
            nextNumber: () => {
              const r = nextDocNumber(s.counters, "productionOrder", CURRENT_YEAR);
              s.counters = r.counters;
              return r.number;
            },
          };
          created = engineSubOrder(s.productionOrders, orderId, lineId, qty, ctx, meta);
          const parent = s.productionOrders.find((o) => o.id === orderId)!;
          const child = s.productionOrders.find((o) => o.id === created[0])!;
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: orderId, action: "shortageSub", label: PO_LABELS.audit.shortageSub, details: child.number, at: now }));
          for (const c of created) s.audit.push(auditEntry({ entity: "productionOrder", entityId: c, action: "release", label: PO_LABELS.audit.release, details: PO_LABELS.sub.parentNote(parent.number), at: now }));
        });
        return created;
      },

      // ---- Inventory documents -------------------------------------------
      postGoodsIssue: (draft) => runStock(set, (w, c, m) => enginePostIssue(w, c, draft, m), "goodsIssue", draft.date),
      postProductionReceipt: (draft) => runStock(set, (w, c, m) => enginePostReceipt(w, c, draft, m), "goodsReceipt", draft.date),
      postComponentReturn: (draft) => runStock(set, (w, c, m) => enginePostReturn(w, c, draft, m), "goodsReceipt", draft.date),
      postOtherReceipt: (draft) => runStock(set, (w, c, m) => enginePostOther(w, c, draft, m), "goodsReceipt", draft.date),
      correctGoodsIssue: (id) => runStock(set, (w, c, m) => engineCorrectIssue(w, c, id, m), "goodsIssue", TODAY),
      correctGoodsReceipt: (id) => runStock(set, (w, c, m) => engineCorrectReceipt(w, c, id, m), "goodsReceipt", TODAY),

      // ---- Operation confirmations ---------------------------------------
      postConfirmation: (draft) => runStock(set, (w, c, m) => enginePostConfirmation(w, c, draft, m), "confirmation", draft.date),
      correctConfirmation: (id) => runStock(set, (w, c, m) => engineCorrectConfirmation(w, c, id, m), "confirmation", TODAY),
      completeProductionOrder: (orderId, opts) => {
        const res = runStock(
          set,
          (w, c, m) => {
            const r = engineComplete(w, c, orderId, opts, m);
            const o = w.orders.find((x) => x.id === orderId)!;
            // No document of its own: every posted document is logged as related.
            return { doc: { id: "", number: o.number, productionOrderId: o.id, isCorrection: false } as unknown as OperationConfirmation, warnings: r.warnings, moves: r.moves, related: r.docs.map((x) => x.id) };
          },
          "confirmation",
          opts.date,
        );
        set((s) => {
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: orderId, action: "completeFully", label: labels.confirmations.complete.auditLabel, details: res.related.join("، ") }));
        });
        return res;
      },

      // ---- Closing ---------------------------------------------------------
      closeProductionOrder: (orderId, date, notes) => {
        const res = runStock(set, (w, c, m) => engineClose(w, c, orderId, m, notes), "closing", date);
        set((s) => {
          s.audit.push(auditEntry({ entity: "productionOrder", entityId: orderId, action: "close", label: PO_LABELS.audit.close, details: res.number }));
        });
        return res;
      },
      reopenProductionOrder: (closingId, notes) => {
        const orderId = get().closings.find((c) => c.id === closingId)?.productionOrderId;
        const res = runStock(set, (w, c, m) => engineReopen(w, c, closingId, m, notes), "closing", TODAY);
        set((s) => {
          if (orderId) s.audit.push(auditEntry({ entity: "productionOrder", entityId: orderId, action: "reopen", label: PO_LABELS.audit.reopen, details: [res.number, notes].filter(Boolean).join(" — ") }));
        });
        return res;
      },
    })),
    {
      name: "mfg-mock-data",
      version: 9,
      skipHydration: true,
      // Any older shape is dropped; the hydrator then reloads everything from the API.
      migrate: () => ({}) as Partial<DataState>,
      partialize: (s) => ({
        reference: s.reference,
        counters: s.counters,
        audit: s.audit,
        workCenters: s.workCenters,
        operations: s.operations.map((o) => ({ ...o, attachments: stripBlobUrls(o.attachments) })),
        boms: s.boms.map((b) => ({ ...b, attachments: stripBlobUrls(b.attachments) })),
        overheadRates: s.overheadRates,
        settings: s.settings,
        productionOrders: s.productionOrders,
        balances: s.balances,
        batches: s.batches,
        costLayers: s.costLayers,
        goodsIssues: s.goodsIssues,
        goodsReceipts: s.goodsReceipts,
        confirmations: s.confirmations,
        closings: s.closings,
      }),
    },
  ),
);

/** Reference data (null until loaded). */
export const useReference = () => useData((s) => s.reference);
export const useDataStatus = () => useData((s) => s.status);
