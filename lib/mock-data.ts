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
import qualityForms from "@/mock-data/reference/quality-forms.json";
import uoms from "@/mock-data/reference/uoms.json";
import warehouses from "@/mock-data/reference/warehouses.json";
import zones from "@/mock-data/reference/zones.json";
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
} as ReferenceData;

export type ReferenceKey = keyof ReferenceData;
export const REFERENCE_KEYS = Object.keys(reference) as ReferenceKey[];
