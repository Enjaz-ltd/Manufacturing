/** Reference (lookup) data shared by every module. Read-only in this mock. */

export interface Organization {
  id: string;
  name: string;
  baseCurrency: string;
  defaultCostCenterId: string;
}

export interface Zone {
  id: string;
  name: string;
  organizationId: string;
  isActive: boolean;
}

export interface Warehouse {
  id: string;
  code: string; // e.g. "م-خام"
  name: string;
  organizationId: string;
  /** InventoryBalanceAccount of the warehouse (§12) */
  inventoryAccount: string;
  isActive: boolean;
}

export interface Uom {
  id: string;
  name: string;
  /** Rounding precision (new Core field, §3): smallest issuable step, e.g. 1 = whole units, 0.001 */
  roundingPrecision: number;
}

export type ItemCategory = "finished" | "semi" | "raw" | "normal";
export type CostMethod = "average" | "standard" | "fifo";
export type Tracking = "batch" | "serial" | "none";

export interface ItemUom {
  uomId: string;
  /** How many base units one of this unit equals */
  factor: number;
}

export interface Item {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  category: ItemCategory;
  /** Item group used by overhead-rate scope "فئة صنف" */
  itemGroupId: string;
  costMethod: CostMethod;
  standardCost?: number;
  /** Current inventory cost per base unit (moving average / latest FIFO layer); null = no stock history */
  currentCost: number | null;
  tracking: Tracking;
  /** Batches carry expiry dates → FEFO; otherwise FIFO */
  hasExpiry?: boolean;
  baseUomId: string;
  uoms: ItemUom[];
  isService: boolean;
  isActive: boolean;
}

export interface ItemGroup {
  id: string;
  name: string;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  jobTitle: string;
  department: string;
  organizationId: string;
  isActive: boolean;
}

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  isActive: boolean;
}

export interface Account {
  number: string;
  name: string;
  type: "asset" | "expense" | "revenue" | "liability";
  isActive: boolean;
}

export interface FixedAsset {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  isActive: boolean;
}

export type QualityFieldType = "number" | "text" | "select";

export interface QualityFormField {
  key: string;
  label: string;
  type: QualityFieldType;
  unit?: string;
  min?: number;
  max?: number;
  options?: string[];
  required: boolean;
}

export interface QualityForm {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  fields: QualityFormField[];
  isActive: boolean;
}

export interface FiscalPeriod {
  id: string; // "2026-12"
  name: string;
  status: "open" | "closed";
}

export interface ReferenceData {
  organization: Organization;
  zones: Zone[];
  warehouses: Warehouse[];
  uoms: Uom[];
  itemGroups: ItemGroup[];
  items: Item[];
  employees: Employee[];
  costCenters: CostCenter[];
  accounts: Account[];
  fixedAssets: FixedAsset[];
  qualityForms: QualityForm[];
  periods: FiscalPeriod[];
  sales: SaleRecord[];
}

/** Sales placeholder (spec-closing §2): quantity sold per product batch, for the closing settlement split. */
export interface SaleRecord {
  id: string;
  number: string;
  date: string;
  customer: string;
  itemId: string;
  batchCode: string;
  qty: number;
  unitCost: number;
  amount: number;
}
