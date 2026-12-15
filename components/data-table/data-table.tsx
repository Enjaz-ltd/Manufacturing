"use client";

import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { EmptyState } from "@/components/common/states";
import { Checkbox } from "@/components/ui/checkbox";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";
import type { Column, SortState } from "./types";

const alignClass = { start: "text-start", end: "text-end", center: "text-center" };

function cmp(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === null || a === undefined || a === "") return 1;
  if (b === null || b === undefined || b === "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "ar", { numeric: true });
}

export const PAGE_SIZES = [10, 20, 50, 100];

/**
 * Data grid in the style of the ERP list screenshot: row checkboxes, sortable
 * headers, optional grouping with subtotals, a total row and pagination.
 */
export function DataTable<T>({
  rows,
  columns,
  getRowId,
  rowHref,
  onRowClick,
  selectable = false,
  selected,
  onSelectedChange,
  showTotals,
  totalLabel = labels.common.total,
  groupBy,
  sort: sortProp,
  onSortChange,
  defaultSort,
  pageSize: pageSizeProp = 20,
  paginate = true,
  empty,
  dense,
  className,
  rowClassName,
  footerExtra,
}: {
  rows: T[];
  columns: Column<T>[];
  getRowId: (row: T) => string;
  rowHref?: (row: T) => string | undefined;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  selected?: string[];
  onSelectedChange?: (ids: string[]) => void;
  showTotals?: boolean;
  totalLabel?: string;
  groupBy?: string | null;
  sort?: SortState | null;
  onSortChange?: (s: SortState | null) => void;
  defaultSort?: SortState;
  pageSize?: number;
  paginate?: boolean;
  empty?: ReactNode;
  dense?: boolean;
  className?: string;
  rowClassName?: (row: T) => string | undefined;
  footerExtra?: ReactNode;
}) {
  const router = useRouter();
  const [innerSort, setInnerSort] = useState<SortState | null>(defaultSort ?? null);
  const sort = sortProp !== undefined ? sortProp : innerSort;
  const setSort = onSortChange ?? setInnerSort;
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(pageSizeProp);
  const [innerSel, setInnerSel] = useState<string[]>([]);
  const sel = selected ?? innerSel;
  const setSel = onSelectedChange ?? setInnerSel;
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.value) return rows;
    const v = col.value;
    const out = [...rows].sort((a, b) => cmp(v(a), v(b)));
    return sort.dir === "desc" ? out.reverse() : out;
  }, [rows, sort, columns]);

  const pageCount = paginate ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = paginate ? sorted.slice(safePage * pageSize, safePage * pageSize + pageSize) : sorted;

  const groupCol = groupBy ? columns.find((c) => c.id === groupBy) : undefined;
  const groups = useMemo(() => {
    if (!groupCol?.value) return null;
    const m = new Map<string, T[]>();
    for (const r of pageRows) {
      const k = String(groupCol.value(r) ?? "—");
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    return [...m.entries()];
  }, [groupCol, pageRows]);

  const hasSums = showTotals ?? columns.some((c) => c.sum);
  const colCount = columns.length + (selectable ? 1 : 0);
  const allOnPage = pageRows.map(getRowId);
  const allSelected = allOnPage.length > 0 && allOnPage.every((id) => sel.includes(id));

  const totalsFor = (list: T[]) =>
    columns.map((c) => {
      if (!c.sum) return null;
      const t = list.reduce((s, r) => s + (c.sum!(r) || 0), 0);
      return c.sumFormat ? c.sumFormat(t) : formatAmount(t);
    });

  const clickRow = (r: T) => {
    if (onRowClick) return onRowClick(r);
    const href = rowHref?.(r);
    if (href) router.push(href);
  };

  const renderRow = (r: T) => {
    const id = getRowId(r);
    const clickable = !!(onRowClick || rowHref?.(r));
    return (
      <tr
        key={id}
        onClick={clickable ? () => clickRow(r) : undefined}
        className={cn(
          "border-b transition-colors last:border-0 hover:bg-accent/50",
          clickable && "cursor-pointer",
          sel.includes(id) && "bg-accent/60",
          rowClassName?.(r),
        )}
      >
        {selectable && (
          <td className="w-10 px-3" onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={sel.includes(id)}
              onCheckedChange={(on) => setSel(on ? [...sel, id] : sel.filter((x) => x !== id))}
              aria-label={labels.common.selected}
            />
          </td>
        )}
        {columns.map((c) => (
          <td key={c.id} className={cn("px-3 whitespace-nowrap", dense ? "py-1.5" : "py-2.5", alignClass[c.align ?? "start"], c.className)}>
            {c.cell ? c.cell(r) : (c.value?.(r) ?? "—")}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              {selectable && (
                <th className="w-10 px-3 py-2.5">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(on) => setSel(on ? [...new Set([...sel, ...allOnPage])] : sel.filter((x) => !allOnPage.includes(x)))}
                    aria-label={labels.common.all}
                  />
                </th>
              )}
              {columns.map((c) => {
                const sortable = c.sortable ?? !!c.value;
                const active = sort?.id === c.id;
                return (
                  <th
                    key={c.id}
                    className={cn("px-3 py-2.5 font-medium whitespace-nowrap", alignClass[c.align ?? "start"], c.headerClassName)}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}
                        onClick={() => {
                          setPage(0);
                          setSort(!active ? { id: c.id, dir: "asc" } : sort!.dir === "asc" ? { id: c.id, dir: "desc" } : null);
                        }}
                      >
                        {active && (sort!.dir === "asc" ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
                        {c.header}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={colCount}>{empty ?? <EmptyState />}</td>
              </tr>
            ) : groups ? (
              groups.map(([k, list]) => {
                const collapsed = collapsedGroups[k];
                const sums = totalsFor(list);
                return (
                  <Fragment key={k}>
                    <tr className="border-b bg-muted/60">
                      <td colSpan={selectable ? 2 : 1} className="px-3 py-2">
                        <button
                          type="button"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold"
                          onClick={() => setCollapsedGroups((g) => ({ ...g, [k]: !collapsed }))}
                        >
                          {collapsed ? <ChevronLeft className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                          {groupCol?.groupLabel ? groupCol.groupLabel(k) : k}
                          <span className="rounded-full bg-background px-1.5 text-[10px] text-muted-foreground">{list.length}</span>
                        </button>
                      </td>
                      {columns.slice(1).map((c, i) => (
                        <td key={c.id} className={cn("px-3 py-2 text-xs font-semibold tabular-nums", alignClass[c.align ?? "start"])}>
                          {sums[i + 1]}
                        </td>
                      ))}
                    </tr>
                    {!collapsed && list.map(renderRow)}
                  </Fragment>
                );
              })
            ) : (
              pageRows.map(renderRow)
            )}
          </tbody>
          {hasSums && pageRows.length > 0 && (
            <tfoot className="bg-table-head text-[13px] font-semibold">
              <tr className="border-t">
                {selectable && <td />}
                {totalsFor(sorted).map((t, i) => (
                  <td key={columns[i].id} className={cn("px-3 py-2.5 whitespace-nowrap tabular-nums", alignClass[columns[i].align ?? "start"])}>
                    {i === 0 ? totalLabel : t}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {paginate && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              {sorted.length === 0 ? 0 : safePage * pageSize + 1}-{Math.min(sorted.length, (safePage + 1) * pageSize)} {labels.common.of}{" "}
              {sorted.length}
            </span>
            <label className="flex items-center gap-1.5">
              {labels.common.rowsPerPage}
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(0);
                }}
                className="h-7 rounded-md border bg-background px-1.5 text-xs tabular-nums"
              >
                {PAGE_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            {sel.length > 0 && (
              <span className="text-foreground">
                {sel.length} {labels.common.selected}
              </span>
            )}
            {footerExtra}
          </div>
          <div className="flex items-center gap-0.5">
            <PagerButton disabled={safePage === 0} onClick={() => setPage(0)} label="first">
              <ChevronsRight className="size-3.5" />
            </PagerButton>
            <PagerButton disabled={safePage === 0} onClick={() => setPage(safePage - 1)} label="prev">
              <ChevronRight className="size-3.5" />
            </PagerButton>
            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border px-2 text-foreground tabular-nums">
              {safePage + 1}
            </span>
            <PagerButton disabled={safePage >= pageCount - 1} onClick={() => setPage(safePage + 1)} label="next">
              <ChevronLeft className="size-3.5" />
            </PagerButton>
            <PagerButton disabled={safePage >= pageCount - 1} onClick={() => setPage(pageCount - 1)} label="last">
              <ChevronsLeft className="size-3.5" />
            </PagerButton>
          </div>
        </div>
      )}
    </div>
  );
}

function PagerButton({ disabled, onClick, children, label }: { disabled?: boolean; onClick: () => void; children: ReactNode; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-7 items-center justify-center rounded-md hover:bg-accent disabled:opacity-40"
    >
      {children}
    </button>
  );
}
