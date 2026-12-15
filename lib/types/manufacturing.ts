import type { Attachment } from "./common";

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
