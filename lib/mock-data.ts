/**
 * Registry of the mock JSON files. Imported ONLY by route handlers in app/api.
 * Pages and components must fetch through the API (see lib/api-client.ts).
 */
import accounts from "@/mock-data/reference/accounts.json";
import costCenters from "@/mock-data/reference/cost-centers.json";
import employees from "@/mock-data/reference/employees.json";
import fixedAssets from "@/mock-data/reference/fixed-assets.json";
import itemGroups from "@/mock-data/reference/item-groups.json";
import items from "@/mock-data/reference/items.json";
import organization from "@/mock-data/reference/organization.json";
import periods from "@/mock-data/reference/periods.json";
import sales from "@/mock-data/reference/sales.json";
import qualityForms from "@/mock-data/reference/quality-forms.json";
import uoms from "@/mock-data/reference/uoms.json";
import warehouses from "@/mock-data/reference/warehouses.json";
import zones from "@/mock-data/reference/zones.json";
import auditSeed from "@/mock-data/audit.json";
import boms from "@/mock-data/manufacturing/boms.json";
import overheadRates from "@/mock-data/manufacturing/overhead-rates.json";
import settings from "@/mock-data/manufacturing/settings.json";
import productionOrders from "@/mock-data/manufacturing/production-orders.json";
import balances from "@/mock-data/inventory/balances.json";
import batches from "@/mock-data/inventory/batches.json";
import costLayers from "@/mock-data/inventory/cost-layers.json";
import goodsIssues from "@/mock-data/inventory/goods-issues.json";
import goodsReceipts from "@/mock-data/inventory/goods-receipts.json";
import operations from "@/mock-data/manufacturing/operations.json";
import confirmations from "@/mock-data/manufacturing/confirmations.json";
import closings from "@/mock-data/manufacturing/closings.json";
import workCenters from "@/mock-data/manufacturing/work-centers.json";
import type { AuditEntry } from "@/lib/types/common";
import type { Batch, CostLayer, GoodsIssue, GoodsReceipt, InventoryBalance } from "@/lib/types/inventory";
import type { Bom, ManufacturingSettings, Operation, OperationConfirmation, OverheadRate, ProductionOrder, ProductionOrderClosing, WorkCenter } from "@/lib/types/manufacturing";
import type { ReferenceData } from "@/lib/types/reference";

export const reference = {
  organization,
  zones,
  warehouses,
  uoms,
  itemGroups,
  items,
  employees,
  costCenters,
  accounts,
  fixedAssets,
  qualityForms,
  periods,
  sales,
} as ReferenceData;

export type ReferenceKey = keyof ReferenceData;
export const REFERENCE_KEYS = Object.keys(reference) as ReferenceKey[];

export const manufacturing = {
  workCenters: workCenters as WorkCenter[],
  operations: operations as Operation[],
  boms: boms as Bom[],
  overheadRates: overheadRates as OverheadRate[],
  settings: settings as ManufacturingSettings,
  productionOrders: productionOrders as unknown as ProductionOrder[],
  confirmations: confirmations as unknown as OperationConfirmation[],
  closings: closings as unknown as ProductionOrderClosing[],
};

export const inventory = {
  balances: balances as InventoryBalance[],
  batches: batches as Batch[],
  costLayers: costLayers as CostLayer[],
  goodsIssues: goodsIssues as unknown as GoodsIssue[],
  goodsReceipts: goodsReceipts as unknown as GoodsReceipt[],
};

export const audit = auditSeed as AuditEntry[];
