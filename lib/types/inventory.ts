/**
 * Inventory slice used by manufacturing (spec-inventory §2, minimal until module 6).
 * Reserved (productionCommitted) and expected (productionOrdered) quantities are derived
 * from the production orders, not stored.
 */
export interface InventoryBalance {
  itemId: string;
  warehouseId: string;
  /** In the item's base unit */
  onHand: number;
  /** Cost per base unit in this warehouse */
  avgCost: number;
}
