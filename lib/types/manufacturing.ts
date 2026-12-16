import type { Attachment } from "./common";
import type { JournalEntry } from "./inventory";

/** Manufacturing module entities. Slices are added module by module. */

export type WorkCenterType = "line" | "machine" | "manual";

export interface WorkCenter {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  type: WorkCenterType;
  zoneId: string | null;
  responsibleUserId: string | null;
  isActive: boolean;
  notes: string;
  costCenterId: string;
  defaultWorkers: number;
  setupMinutes: number;
  cleanupMinutes: number;
  laborRatePerHour: number;
  machineRatePerHour: number;
  equipment: { assetId: string }[];
  /** Empty = everyone allowed */
  allowedEmployees: { employeeId: string }[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface Operation {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  /** Suggested when the template is added to a BOM */
  defaultWorkCenterId: string | null;
  /** Per BOM base quantity */
  runMinutes: number;
  /** null = take from the work center; 0 = automatic or waiting */
  workers: number | null;
  /** Not costed (cooling, drying) */
  waitMinutes: number;
  usesMachine: boolean;
  machineMinutes: number;
  /** Rich text shown to the worker on the work order */
  instructions: string;
  attachments: Attachment[];
  qualityFormId: string | null;
  isActive: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

// ---- Bills of materials (spec-boms §2) ---------------------------------

export type BomType = "manufacture" | "phantom";
export type BomStatus = "draft" | "active" | "archived";
export type ConsumptionPolicy = "strict" | "flexible";
export type Readiness = "all_materials" | "first_operation";
export type IssueMethod = "backflush" | "manual";
export type SubstitutionStrategy = "manual" | "auto_by_availability";

export interface BomSubstitute {
  itemId: string;
  /** Substitute quantity that replaces one unit of the original component */
  equivalentQty: number;
  uomId: string;
  priority: number;
  notes: string;
}

export interface BomComponent {
  id: string;
  seq: number;
  itemId: string;
  /** Per BOM base quantity */
  qty: number;
  uomId: string;
  /** Not multiplied by the order factor */
  isFixedQty: boolean;
  scrapPct: number;
  bomOperationSeq: number | null;
  issueWarehouseId: string | null;
  issueMethod: IssueMethod;
  substitutionStrategy: SubstitutionStrategy;
  substitutes: BomSubstitute[];
}

/** Copied from an operation template, then edited on the BOM. */
export interface BomOperation {
  id: string;
  seq: number;
  /** Source template (null if added without one) */
  operationId: string | null;
  name: string;
  workCenterId: string;
  runMinutes: number;
  /** null = the work center's default workers */
  workers: number | null;
  waitMinutes: number;
  usesMachine: boolean;
  machineMinutes: number;
  instructions: string;
  qualityFormId: string | null;
}

export interface BomByProduct {
  id: string;
  itemId: string;
  qty: number;
  uomId: string;
  bomOperationSeq: number | null;
  costSharePct: number;
}

export interface Bom {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  productItemId: string;
  baseQty: number;
  uomId: string;
  type: BomType;
  /** Per product: 1, 2, … */
  version: number;
  status: BomStatus;
  isDefault: boolean;
  consumptionPolicy: ConsumptionPolicy;
  /** Strict policy only */
  issueTolerancePct: number;
  overproductionPct: number;
  readiness: Readiness;
  productScrapPct: number;
  receiptWarehouseId: string | null;
  notes: string;
  attachments: Attachment[];
  components: BomComponent[];
  operations: BomOperation[];
  byProducts: BomByProduct[];
  /** The version this one was created from ("new version"); archived when this one is activated */
  sourceBomId: string | null;
  activatedBy: string | null;
  activatedAt: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

// ---- Overhead rates & settings (spec-overhead-settings §2) --------------

export type OverheadBasis = "material_cost" | "labor_cost" | "machine_cost" | "labor_hours" | "machine_hours" | "produced_qty" | "per_document";
export type OverheadScope = "all" | "work_center" | "item_category" | "product";

export interface OverheadRate {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  description: string;
  isActive: boolean;
  basis: OverheadBasis;
  /** % for cost bases; amount per hour/unit/document otherwise */
  rate: number;
  scope: OverheadScope;
  /** Work center / item group / item id depending on scope */
  scopeRefId: string | null;
  absorptionAccount: string;
  costCenterId: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface ManufacturingSettings {
  organizationId: string;
  defaultIssueWarehouseId: string;
  defaultReceiptWarehouseId: string;
  wipAccount: string;
  laborAbsorptionAccount: string;
  machineAbsorptionAccount: string;
  variance: {
    materialQty: string;
    materialPrice: string;
    substitution: string;
    resourceUsage: string;
    resourcePrice: string;
    overhead: string;
    outputPrice: string;
    other: string;
  };
  scrapAccount: string;
  updatedAt: string;
  updatedBy: string;
}

// ---- Production orders (spec-production-orders §2) ----------------------

export type OrderStatus = "draft" | "released" | "in_progress" | "produced" | "closed" | "cancelled";
export type OrderPriority = "normal" | "urgent";
export type OrderSource = "manual" | "sales_order" | "parent_order";
export type LineAvailability = "available" | "available_substitute" | "partial" | "unavailable";
export type WorkOrderStatus = "waiting" | "ready" | "in_progress" | "done";

/** Rules fixed from the BOM at release (read only). */
export interface OrderRules {
  consumptionPolicy: ConsumptionPolicy;
  issueTolerancePct: number;
  overproductionPct: number;
  readiness: Readiness;
  productScrapPct: number;
}

export interface OrderComponent {
  id: string;
  /** BOM component the line came from (the phantom line for exploded children) */
  bomComponentId: string;
  seq: number;
  itemId: string;
  uomId: string;
  /** Component unit → item base (stock) unit */
  stockFactor: number;
  plannedQty: number;
  /** Currently reserved for the line (decreases on issue, RS-3) — in `uomId` */
  reservedQty: number;
  issuedQty: number;
  returnedQty: number;
  issueWarehouseId: string;
  issueMethod: IssueMethod;
  bomOperationSeq: number | null;
  substitutes: BomSubstitute[];
  substitutionStrategy: SubstitutionStrategy;
  pinnedBatchId: string | null;
  /** Phantom chain the line came from (BOM codes), outermost first */
  fromPhantom: string[];
  isUnplanned: boolean;
  substituteForLineId: string | null;
  /** Original line: equivalent quantity covered by substitute issues, net of their returns (line unit) */
  substitutedQty: number;
}

export interface WorkOrderActual {
  good: number;
  scrap: number;
  /** Labor hours: the employees' run hours of the confirmations (CF-6) */
  runH: number;
  machineH: number;
  setupH: number;
  cleanupH: number;
}

export interface WorkOrder {
  seq: number;
  operationId: string | null;
  name: string;
  workCenterId: string;
  plannedRunH: number;
  plannedWaitH: number;
  plannedMachineH: number;
  /** Setup + cleanup, charged on the first work order of each center */
  plannedSetupH: number;
  workers: number;
  qualityFormId: string | null;
  status: WorkOrderStatus;
  actual: WorkOrderActual;
}

export interface OrderByProduct {
  itemId: string;
  uomId: string;
  plannedQty: number;
  receivedQty: number;
  costSharePct: number;
}

export interface PlannedMaterialCost {
  lineId: string;
  itemId: string;
  qty: number;
  uomId: string;
  unitCost: number;
  amount: number;
}

export interface PlannedResourceCost {
  seq: number;
  workCenterId: string;
  runLabor: number;
  runMachine: number;
  setupLabor: number;
  setupMachine: number;
}

export interface PlannedOverheadLine {
  rateId: string;
  code: string;
  name: string;
  basis: OverheadBasis;
  rate: number;
  absorptionAccount: string;
  costCenterId: string | null;
  baseAmount: number;
  amount: number;
}

export interface PlannedCost {
  materials: PlannedMaterialCost[];
  resources: PlannedResourceCost[];
  overheadLines: PlannedOverheadLine[];
  byProducts: { itemId: string; qty: number; uomId: string; sharePct: number; amount: number; unitCost: number }[];
  /** total = materials + labor + machine + overhead; net = total − by-product shares */
  totals: { materials: number; labor: number; machine: number; overhead: number; total: number; byProducts: number; net: number };
  /** net ÷ good order quantity */
  unitCost: number;
  /** Work-center rates at release */
  plannedRates: { workCenterId: string; laborRatePerHour: number; machineRatePerHour: number }[];
}

export interface ProductionOrder {
  id: string;
  number: string;
  date: string;
  organizationId: string;
  productItemId: string;
  bomId: string;
  qty: number;
  uomId: string;
  plannedStart: string;
  plannedEnd: string;
  priority: OrderPriority;
  receiptWarehouseId: string;
  source: OrderSource;
  /** Display only (sales module placeholder) */
  salesOrderRef: string | null;
  parentOrderId: string | null;
  parentComponentLineId: string | null;
  status: OrderStatus;
  noReservation: boolean;
  noReservationBy: { user: string; at: string } | null;
  notes: string;
  // Snapshot fixed at release
  rules: OrderRules | null;
  components: OrderComponent[];
  workOrders: WorkOrder[];
  byProducts: OrderByProduct[];
  plannedCost: PlannedCost | null;
  plannedProductionQty: number;
  receivedQty: number;
  scrapQty: number;
  releasedAt: string | null;
  releasedBy: string | null;
  producedAt: string | null;
  closedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

// ---- Operation confirmations (spec-confirmations §2) ----------------------

export type ConfirmationType = "partial" | "final";

export interface ConfirmationEmployee {
  employeeId: string;
  /** Run hours only (CF-6) */
  hours: number;
}

export type QualityValues = Record<string, string | number | null>;

export interface OperationConfirmation {
  id: string;
  number: string;
  date: string;
  postedAt: string;
  postedBy: string;
  productionOrderId: string;
  workOrderSeq: number;
  workCenterId: string;
  type: ConfirmationType;
  goodQty: number;
  scrapQty: number;
  scrapReason: string;
  setupH: number;
  machineH: number;
  cleanupH: number;
  employees: ConfirmationEmployee[];
  laborH: number;
  /** Fixed from the work center at posting (CF-7) */
  laborRate: number;
  machineRate: number;
  defaultWorkers: number;
  laborAmount: number;
  machineAmount: number;
  amount: number;
  qualityFormId: string | null;
  qualityResult: QualityValues | null;
  notes: string;
  backflushIssueId: string | null;
  journal: JournalEntry;
  isCorrection: boolean;
  correctsId: string | null;
  correctedById: string | null;
}

// ---- Production order closing (spec-closing §2) ---------------------------

export type VarianceCategory = "materialQty" | "materialPrice" | "substitution" | "resourceUsage" | "resourcePrice" | "overhead" | "scrap" | "outputPrice" | "other";

export interface VarianceDetail {
  /** Item or work center the amount comes from (null: the order as a whole) */
  itemId: string | null;
  workCenterId: string | null;
  /** Resource variances: labor or machine */
  resource: "labor" | "machine" | null;
  /** Quantities / hours behind the amount, e.g. actual and target hours */
  actual: number | null;
  target: number | null;
  amount: number;
  /** Cost center of the P&L line (CL-11) */
  costCenterId: string | null;
}

export interface ClosingVariance {
  category: VarianceCategory;
  amount: number;
  details: VarianceDetail[];
}

export interface ClosingOverheadLine {
  rateId: string;
  code: string;
  name: string;
  basis: OverheadBasis;
  /** Rate on the rule at closing */
  rate: number;
  baseAmount: number;
  amount: number;
  absorptionAccount: string;
  costCenterId: string | null;
}

export type ClosingCostKey = "materials" | "labor" | "machine" | "overhead" | "byProducts" | "total";

export interface ClosingCostRow {
  key: ClosingCostKey;
  planned: number;
  target: number;
  actual: number;
  variance: number;
}

export interface WipMovement {
  docType: "goodsIssue" | "goodsReceipt" | "confirmation" | "overhead";
  docId: string | null;
  number: string;
  date: string;
  amount: number;
}

/** Inventory share applied to the product's cost (average: the balance; FIFO: the receipt layers). */
export interface ClosingStockAdjustment {
  itemId: string;
  warehouseId: string;
  amount: number;
  layers: { layerId: string; qty: number; unitDelta: number }[];
}

export interface ClosingSettlement {
  method: "standard" | "average" | "fifo";
  /** CL-7: abnormal scrap, always expensed */
  scrap: number;
  /** WIP after the scrap: settled by method */
  remainder: number;
  receivedQty: number;
  soldQty: number;
  stockQty: number;
  inventoryShare: number;
  cogsShare: number;
  /** Standard: one line per category / cost center */
  standardLines: { category: VarianceCategory; account: string; amount: number; costCenterId: string | null }[];
  adjustment: ClosingStockAdjustment | null;
}

export interface ProductionOrderClosing {
  id: string;
  number: string;
  date: string;
  postedAt: string;
  postedBy: string;
  productionOrderId: string;
  productItemId: string;
  costMethod: "standard" | "average" | "fifo";
  receivedQty: number;
  scrapQty: number;
  /** Good received + scrap: the quantity the target cost is computed for */
  targetQty: number;
  actualOverheadLines: ClosingOverheadLine[];
  actualOverhead: number;
  wipMovements: WipMovement[];
  /** WIP of the order before the actual overhead */
  wipBeforeOverhead: number;
  /** After the actual overhead: the difference that is classified */
  wipBeforeClose: number;
  costRows: ClosingCostRow[];
  variances: ClosingVariance[];
  settlement: ClosingSettlement;
  warnings: string[];
  journal: JournalEntry;
  isCorrection: boolean;
  correctsId: string | null;
  correctedById: string | null;
  notes: string;
}
