/**
 * Inventory slice used by manufacturing (spec-inventory §2).
 * Reserved (productionCommitted) and expected (productionOrdered) quantities are derived
 * from the production orders, not stored. All stock quantities are in the item's base unit.
 */
export interface InventoryBalance {
  itemId: string;
  warehouseId: string;
  /** In the item's base unit */
  onHand: number;
  /** Moving-average cost per base unit in this warehouse (FIFO items: cost of the remaining layers) */
  avgCost: number;
}

export type BatchStatus = "available" | "locked";

export interface Batch {
  id: string;
  code: string;
  itemId: string;
  warehouseId: string;
  qty: number;
  productionDate: string;
  expiryDate: string | null;
  receivedAt: string;
  status: BatchStatus;
  /** Receipt that created it (null for opening stock) */
  sourceDocId: string | null;
}

/** FIFO cost layer (items with cost method FIFO). */
export interface CostLayer {
  id: string;
  itemId: string;
  warehouseId: string;
  date: string;
  /** Remaining quantity */
  qty: number;
  originalQty: number;
  unitCost: number;
  sourceDocId: string | null;
}

export interface JournalLine {
  account: string;
  debit: number;
  credit: number;
  memo: string;
  /** Cost center of absorption lines (confirmations: the work center's) */
  costCenterId?: string;
}

export interface JournalEntry {
  number: string;
  date: string;
  /** Production order number (or the document's own reference) */
  ref: string;
  lines: JournalLine[];
}

export interface BatchUse {
  batchId: string;
  qty: number;
}

export interface LayerUse {
  layerId: string;
  qty: number;
  unitCost: number;
}

export type IssueSource = "manual" | "backflush";

export interface GoodsIssueLine {
  id: string;
  /** Order component line (the substitute / unplanned line for those) */
  componentLineId: string;
  itemId: string;
  /** In the line unit */
  qty: number;
  uomId: string;
  /** In the item's base unit */
  stockQty: number;
  warehouseId: string;
  batches: BatchUse[];
  layers: LayerUse[];
  /** "بديل عن X" */
  substituteForItemId: string | null;
  /** Per base unit */
  unitCost: number;
  amount: number;
  /** Reservation of the line consumed by this issue (line unit) — a correction gives it back */
  reservedUsed: number;
}

export interface GoodsIssue {
  id: string;
  number: string;
  date: string;
  postedAt: string;
  postedBy: string;
  baseType: "production_order";
  productionOrderId: string;
  source: IssueSource;
  /** Number of the document that triggered a backflush (receipt / confirmation) */
  triggeredBy: string | null;
  isCorrection: boolean;
  correctsId: string | null;
  correctedById: string | null;
  lines: GoodsIssueLine[];
  journal: JournalEntry;
  amount: number;
  notes: string;
}

export type ReceiptKind = "production_receipt" | "component_return" | "other_receipt";
export type ReceiptLineRole = "product" | "by_product" | "component" | "other";

export interface GoodsReceiptLine {
  id: string;
  role: ReceiptLineRole;
  /** Returned order component line */
  componentLineId: string | null;
  itemId: string;
  /** In the line unit (order unit for the product) */
  qty: number;
  uomId: string;
  stockQty: number;
  warehouseId: string;
  /** Batches received into / returned to */
  batches: BatchUse[];
  /** FIFO layer created (or restored) */
  layers: LayerUse[];
  unitCost: number;
  amount: number;
}

export interface GoodsReceipt {
  id: string;
  number: string;
  date: string;
  postedAt: string;
  postedBy: string;
  kind: ReceiptKind;
  productionOrderId: string | null;
  /** GR-3 "آخر استلام — أنهِ الأمر" */
  isLastReceipt: boolean;
  /** Other receipt: supplier / purchase reference */
  sourceRef: string | null;
  /** GR-6: automatic issue posted with this receipt */
  backflushIssueId: string | null;
  isCorrection: boolean;
  correctsId: string | null;
  correctedById: string | null;
  lines: GoodsReceiptLine[];
  journal: JournalEntry;
  amount: number;
  notes: string;
}
