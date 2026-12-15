/**
 * BOM explosion (spec-boms §4, spec-production-orders PO-1…PO-4) and cycle checks (BOM-1).
 * Pure functions, no React.
 */
import type { Bom, BomComponent, BomSubstitute, IssueMethod, SubstitutionStrategy } from "@/lib/types/manufacturing";
import type { Item, Uom } from "@/lib/types/reference";

export interface BomContext {
  boms: Bom[];
  items: Item[];
  uoms: Uom[];
}

export type ComponentKind = "raw" | "normal" | "semi" | "finished" | "phantom";

export class BomCycleError extends Error {
  constructor(public path: string[]) {
    super(`BOM cycle: ${path.join(" → ")}`);
  }
}

const EPS = 1e-9;

/** Rounds to 6 decimals to keep float noise out of the UI and tests. */
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** PO-3: round up to the unit's rounding precision (1 = whole units, 0.001 …). */
export function roundUp(qty: number, precision: number): number {
  if (!precision || precision <= 0) return round6(qty);
  return round6(Math.ceil(qty / precision - EPS) * precision);
}

/** The BOM that drives an item's behaviour: its default active BOM. */
export function defaultActiveBom(boms: Bom[], itemId: string): Bom | undefined {
  return boms.find((b) => b.productItemId === itemId && b.status === "active" && b.isDefault);
}

/** How many base units one `uomId` of the item equals (1 for the base unit, undefined if not an item unit). */
export function uomFactor(item: Item | undefined, uomId: string): number | undefined {
  if (!item) return undefined;
  if (item.baseUomId === uomId) return 1;
  return item.uoms.find((u) => u.uomId === uomId)?.factor;
}

/** Converts a quantity between two units of the same item. */
export function convert(item: Item | undefined, qty: number, fromUom: string, toUom: string): number {
  if (fromUom === toUom) return qty;
  const f = uomFactor(item, fromUom);
  const t = uomFactor(item, toUom);
  if (!f || !t) return qty;
  return (qty * f) / t;
}

/** Display kind of a component (spec §2: derived from its default active BOM). */
export function componentKind(ctx: Pick<BomContext, "boms" | "items">, itemId: string): ComponentKind {
  const bom = defaultActiveBom(ctx.boms, itemId);
  const item = ctx.items.find((i) => i.id === itemId);
  if (bom?.type === "phantom") return "phantom";
  if (bom) return item?.category === "finished" ? "finished" : "semi";
  return item?.category === "raw" ? "raw" : item?.category === "finished" ? "finished" : item?.category === "semi" ? "semi" : "normal";
}

/**
 * BOM-1: looks for a path from the BOM's product back to itself through components
 * and substitutes, following every non-archived BOM of each item. `bom` replaces
 * the stored version with the same id (so drafts are checked as edited).
 * Returns the item path (product … product) or null.
 */
export function findCycle(bom: Pick<Bom, "id" | "productItemId" | "components">, boms: Bom[]): string[] | null {
  const target = bom.productItemId;
  const live = boms.filter((b) => b.id !== bom.id && b.status !== "archived");
  const childrenOf = (itemId: string): string[] => {
    const sources = itemId === target ? [bom] : live.filter((b) => b.productItemId === itemId);
    return sources.flatMap((b) => b.components.flatMap((c) => [c.itemId, ...c.substitutes.map((s) => s.itemId)]));
  };
  const seen = new Set<string>();
  const walk = (itemId: string, path: string[]): string[] | null => {
    for (const child of childrenOf(itemId)) {
      if (child === target) return [...path, child];
      if (seen.has(child)) continue;
      seen.add(child);
      const found = walk(child, [...path, child]);
      if (found) return found;
    }
    return null;
  };
  return walk(target, [target]);
}

export interface ExplodedLine {
  /** Original BOM component this line came from (the phantom line for exploded children) */
  componentId: string;
  seq: number;
  itemId: string;
  /** Planned quantity in `uomId`, rounded up (PO-3) */
  qty: number;
  uomId: string;
  /** Planned quantity in the item's base (stock) unit */
  stockQty: number;
  isFixedQty: boolean;
  scrapPct: number;
  bomOperationSeq: number | null;
  issueWarehouseId: string | null;
  issueMethod: IssueMethod;
  substitutionStrategy: SubstitutionStrategy;
  substitutes: BomSubstitute[];
  /** Phantom chain the line came from, outermost first (BOM codes) */
  fromPhantom: string[];
}

export interface Explosion {
  /** PO-1: order quantity in the BOM unit × (1 + product scrap %) */
  plannedQty: number;
  /** plannedQty ÷ baseQty — multiplies run and machine times (PO-7) */
  factor: number;
  lines: ExplodedLine[];
}

/**
 * PO-1…PO-4: explodes a BOM for an order quantity (in the BOM unit, or `orderUomId`).
 * Phantoms are replaced by their components on every level; their lines inherit the
 * phantom line's operation, issue warehouse and issue method.
 */
export function explodeBom(bom: Bom, orderQty: number, ctx: BomContext, orderUomId?: string): Explosion {
  const cycle = findCycle(bom, ctx.boms);
  if (cycle) throw new BomCycleError(cycle);
  const items = new Map(ctx.items.map((i) => [i.id, i]));
  const uoms = new Map(ctx.uoms.map((u) => [u.id, u]));
  const product = items.get(bom.productItemId);
  const qtyInBomUom = orderUomId ? convert(product, orderQty, orderUomId, bom.uomId) : orderQty;
  const plannedQty = round6(qtyInBomUom * (1 + bom.productScrapPct / 100));
  const factor = plannedQty / bom.baseQty;

  const lines: ExplodedLine[] = [];
  const expand = (
    c: BomComponent,
    rawQty: number,
    inherit: Pick<ExplodedLine, "componentId" | "bomOperationSeq" | "issueWarehouseId" | "issueMethod"> | null,
    chain: string[],
  ) => {
    const item = items.get(c.itemId);
    const phantom = defaultActiveBom(ctx.boms, c.itemId);
    if (phantom?.type === "phantom") {
      // PO-4: line qty × child qty ÷ phantom base (with each level's scrap).
      const lineInPhantomUom = convert(item, rawQty, c.uomId, phantom.uomId);
      const carry = inherit ?? { componentId: c.id, bomOperationSeq: c.bomOperationSeq, issueWarehouseId: c.issueWarehouseId, issueMethod: c.issueMethod };
      for (const child of [...phantom.components].sort((a, b) => a.seq - b.seq)) {
        const childRaw = (child.isFixedQty ? child.qty : (child.qty * lineInPhantomUom) / phantom.baseQty) * (1 + child.scrapPct / 100);
        expand(child, childRaw, carry, [...chain, phantom.code]);
      }
      return;
    }
    const qty = roundUp(rawQty, uoms.get(c.uomId)?.roundingPrecision ?? 0);
    lines.push({
      componentId: inherit?.componentId ?? c.id,
      seq: c.seq,
      itemId: c.itemId,
      qty,
      uomId: c.uomId,
      stockQty: round6(convert(item, qty, c.uomId, item?.baseUomId ?? c.uomId)),
      isFixedQty: c.isFixedQty,
      scrapPct: c.scrapPct,
      bomOperationSeq: inherit ? inherit.bomOperationSeq : c.bomOperationSeq,
      issueWarehouseId: inherit ? inherit.issueWarehouseId ?? c.issueWarehouseId : c.issueWarehouseId,
      issueMethod: inherit ? inherit.issueMethod : c.issueMethod,
      substitutionStrategy: c.substitutionStrategy,
      substitutes: c.substitutes,
      fromPhantom: chain,
    });
  };

  for (const c of [...bom.components].sort((a, b) => a.seq - b.seq)) {
    // PO-2: proportional × factor, fixed as is, then + component scrap.
    const raw = (c.isFixedQty ? c.qty : c.qty * factor) * (1 + c.scrapPct / 100);
    expand(c, raw, null, []);
  }
  return { plannedQty, factor, lines };
}

export interface BomTreeNode {
  id: string;
  itemId: string;
  /** Quantity per parent BOM base quantity (scrap included, not rounded) */
  qty: number;
  uomId: string;
  kind: ComponentKind;
  isFixedQty: boolean;
  /** BOM whose components are the children (semi-finished or phantom) */
  bomId: string | null;
  children: BomTreeNode[];
  cycle?: boolean;
}

/** Multi-level structure for the tree tab: phantoms and semi-finished items expand to their default active BOM. */
export function bomTree(bom: Bom, ctx: Pick<BomContext, "boms" | "items">): BomTreeNode[] {
  const items = new Map(ctx.items.map((i) => [i.id, i]));
  const build = (b: Bom, scale: number, path: string[], prefix: string): BomTreeNode[] =>
    [...b.components]
      .sort((x, y) => x.seq - y.seq)
      .map((c) => {
        const qty = round6((c.isFixedQty ? c.qty : c.qty * scale) * (1 + c.scrapPct / 100));
        const child = defaultActiveBom(ctx.boms, c.itemId);
        const id = `${prefix}${c.id}`;
        const cycle = path.includes(c.itemId);
        const node: BomTreeNode = { id, itemId: c.itemId, qty, uomId: c.uomId, kind: componentKind(ctx, c.itemId), isFixedQty: c.isFixedQty, bomId: child?.id ?? null, children: [], cycle };
        if (child && !cycle) {
          const inChildUom = convert(items.get(c.itemId), qty, c.uomId, child.uomId);
          node.children = build(child, inChildUom / child.baseQty, [...path, c.itemId], `${id}/`);
        }
        return node;
      });
  return build(bom, 1, [bom.productItemId], "");
}
