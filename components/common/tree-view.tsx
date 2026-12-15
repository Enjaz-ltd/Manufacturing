"use client";

import { ChevronDown, ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

export interface TreeNode {
  id: string;
  label: ReactNode;
  /** Right-hand columns (quantity, cost …) */
  cells?: ReactNode[];
  badge?: ReactNode;
  children?: TreeNode[];
}

/**
 * Tree with optional aligned columns (BOM explosion, sub-order tree, batch genealogy).
 */
export function TreeView({
  nodes,
  columns,
  defaultExpandedDepth = 2,
  className,
}: {
  nodes: TreeNode[];
  columns?: string[];
  defaultExpandedDepth?: number;
  className?: string;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [allState, setAllState] = useState<boolean | null>(null);

  const isOpen = (id: string, depth: number) => expanded[id] ?? allState ?? depth < defaultExpandedDepth;

  const rows: ReactNode[] = [];
  const walk = (list: TreeNode[], depth: number) => {
    for (const n of list) {
      const has = !!n.children?.length;
      const open = has && isOpen(n.id, depth);
      rows.push(
        <tr key={n.id} className="border-b last:border-0 hover:bg-accent/40">
          <td className="py-1.5 pe-3">
            <div className="flex items-center gap-1" style={{ paddingInlineStart: depth * 20 }}>
              {has ? (
                <button
                  type="button"
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                  onClick={() => setExpanded((e) => ({ ...e, [n.id]: !open }))}
                  aria-expanded={open}
                >
                  {open ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
                </button>
              ) : (
                <span className="inline-block w-[18px]" />
              )}
              <span className="truncate">{n.label}</span>
              {n.badge}
            </div>
          </td>
          {columns?.map((_, i) => (
            <td key={i} className="px-3 py-1.5 text-end tabular-nums whitespace-nowrap">
              {n.cells?.[i]}
            </td>
          ))}
        </tr>,
      );
      if (open) walk(n.children!, depth + 1);
    }
  };
  walk(nodes, 0);

  return (
    <div className={cn("overflow-x-auto rounded-xl border", className)}>
      <div className="flex justify-end gap-1 border-b bg-table-head px-2 py-1">
        <button
          type="button"
          className="rounded px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent"
          onClick={() => {
            setExpanded({});
            setAllState(true);
          }}
        >
          {labels.common.expandAll}
        </button>
        <button
          type="button"
          className="rounded px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent"
          onClick={() => {
            setExpanded({});
            setAllState(false);
          }}
        >
          {labels.common.collapseAll}
        </button>
      </div>
      <table className="w-full text-sm">
        {columns && (
          <thead className="bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 ps-3 text-start font-medium" />
              {columns.map((c) => (
                <th key={c} className="px-3 py-2 text-end font-medium whitespace-nowrap">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody className="[&_td:first-child]:ps-2">{rows}</tbody>
      </table>
    </div>
  );
}
