"use client";

import Link from "next/link";
import { Columns3, Ellipsis, Filter, ListTree, Plus, Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { CountChip } from "@/components/common/status-badge";
import { ErrorState, LoadingSkeleton } from "@/components/common/states";
import { FilterSelect } from "@/components/common/filter-select";
import { Breadcrumbs, type Crumb } from "@/components/shell/breadcrumbs";
import { Can } from "@/components/shell/can";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { labels } from "@/lib/i18n/labels";
import type { Permission } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { DataTable } from "./data-table";
import type { Column, ListFilter, SortState, StatusTab } from "./types";

export interface ListAction {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

/**
 * List screen in the style of the "فاتورة المبيعات" screenshot:
 * breadcrumbs + [إجراءات][+ إضافة]; card with status tabs (count chips),
 * search + فلاتر on the start side, تجميع حسب + الأعمدة on the end side; DataTable.
 */
export function ListPage<T>({
  rows,
  loading,
  error,
  onRetry,
  columns,
  getRowId,
  rowHref,
  tabs,
  filters,
  search,
  searchPlaceholder = labels.common.searchPlaceholder,
  addHref,
  onAdd,
  addLabel = labels.common.add,
  addPerm,
  actions,
  kpis,
  crumbs,
  defaultSort,
  selectable = true,
  empty,
  headerExtra,
  rowClassName,
}: {
  rows: T[] | undefined;
  loading?: boolean;
  error?: boolean;
  onRetry?: () => void;
  columns: Column<T>[];
  getRowId: (row: T) => string;
  rowHref?: (row: T) => string | undefined;
  tabs?: StatusTab<T>[];
  filters?: ListFilter<T>[];
  /** Text to search in, per row */
  search?: (row: T) => string;
  searchPlaceholder?: string;
  addHref?: string;
  onAdd?: () => void;
  addLabel?: string;
  addPerm?: Permission;
  actions?: ListAction[];
  kpis?: ReactNode;
  crumbs?: Crumb[];
  defaultSort?: SortState;
  selectable?: boolean;
  empty?: ReactNode;
  headerExtra?: ReactNode;
  rowClassName?: (row: T) => string | undefined;
}) {
  const [tab, setTab] = useState(tabs?.[0]?.key ?? "all");
  const [q, setQ] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterValues, setFilterValues] = useState<Record<string, string[]>>({});
  const [groupBy, setGroupBy] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(columns.filter((c) => c.hidden).map((c) => [c.id, true])),
  );

  const all = useMemo(() => rows ?? [], [rows]);

  // Rows after search + filters (tabs counted on this set).
  const base = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((r) => {
      if (needle && search && !search(r).toLowerCase().includes(needle)) return false;
      for (const f of filters ?? []) {
        const v = filterValues[f.id];
        if (v?.length && !f.match(r, v)) return false;
      }
      return true;
    });
  }, [all, q, search, filters, filterValues]);

  const activeTab = tabs?.find((t) => t.key === tab);
  const visibleRows = useMemo(() => (activeTab?.filter ? base.filter(activeTab.filter) : base), [base, activeTab]);
  const visibleColumns = columns.filter((c) => !hidden[c.id]);
  const activeFilterCount = Object.values(filterValues).filter((v) => v.length).length;

  const addButton = (allowed: boolean) =>
    addHref && allowed ? (
      <Link href={addHref} className={cn(buttonVariants({ size: "lg" }), "bg-brand text-brand-foreground hover:bg-brand/90")}>
        <Plus />
        {addLabel}
      </Link>
    ) : (
      <button
        type="button"
        disabled={!allowed}
        onClick={onAdd}
        className={cn(buttonVariants({ size: "lg" }), "bg-brand text-brand-foreground hover:bg-brand/90")}
      >
        <Plus />
        {addLabel}
      </button>
    );

  return (
    <div className="flex flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs extra={crumbs} />
        <div className="flex items-center gap-2">
          {headerExtra}
          {actions?.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={buttonVariants({ variant: "outline", size: "lg" })}>
                <Ellipsis />
                {labels.common.actions}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-48">
                {actions.map((a) => (
                  <DropdownMenuItem key={a.label} disabled={a.disabled} onClick={a.onClick}>
                    {a.icon}
                    {a.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          {(addHref || onAdd) && (addPerm ? <Can perm={addPerm}>{addButton}</Can> : addButton(true))}
        </div>
      </div>

      {kpis}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card">
        {tabs && tabs.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto border-b px-3">
            {tabs.map((t) => {
              const count = t.filter ? base.filter(t.filter).length : base.length;
              const active = t.key === tab;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "relative flex h-11 items-center gap-1.5 px-3 text-[13px] whitespace-nowrap transition-colors",
                    active ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <CountChip count={count} tone={count > 0 ? t.tone : "neutral"} active={active} />
                  {t.label}
                  {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary" />}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-8 w-full rounded-lg border border-input bg-transparent ps-8 pe-2.5 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
              />
            </div>
            {filters && filters.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFilters((s) => !s)}
                className={cn(buttonVariants({ variant: "outline" }), (showFilters || activeFilterCount > 0) && "bg-accent")}
              >
                <Filter />
                {labels.common.filters}
                {activeFilterCount > 0 && <CountChip count={activeFilterCount} active />}
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            {columns.some((c) => c.groupable) && (
              <DropdownMenu>
                <DropdownMenuTrigger className={cn(buttonVariants({ variant: "ghost" }), "text-muted-foreground", groupBy && "text-foreground")}>
                  <ListTree />
                  {labels.common.groupBy}
                  {groupBy && <span className="text-xs">: {columns.find((c) => c.id === groupBy)?.header}</span>}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  <DropdownMenuRadioGroup value={groupBy ?? ""} onValueChange={(v) => setGroupBy(v || null)}>
                    <DropdownMenuRadioItem value="">{labels.common.noGrouping}</DropdownMenuRadioItem>
                    {columns
                      .filter((c) => c.groupable)
                      .map((c) => (
                        <DropdownMenuRadioItem key={c.id} value={c.id}>
                          {c.header}
                        </DropdownMenuRadioItem>
                      ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger className={cn(buttonVariants({ variant: "ghost" }), "text-muted-foreground")}>
                <Columns3 />
                {labels.common.columns}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-80 min-w-48 overflow-y-auto">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>{labels.common.columns}</DropdownMenuLabel>
                  {columns
                    .filter((c) => !c.fixed)
                    .map((c) => (
                      <DropdownMenuCheckboxItem
                        key={c.id}
                        checked={!hidden[c.id]}
                        onCheckedChange={(on) => setHidden((h) => ({ ...h, [c.id]: !on }))}
                      >
                        {c.header}
                      </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {showFilters && filters && (
          <div className="flex flex-wrap items-center gap-2 border-t bg-surface/60 px-3 py-2">
            {filters.map((f) => (
              <FilterSelect
                key={f.id}
                label={f.label}
                options={typeof f.options === "function" ? f.options(all) : f.options}
                value={filterValues[f.id] ?? []}
                onChange={(v) => setFilterValues((s) => ({ ...s, [f.id]: v }))}
              />
            ))}
            {activeFilterCount > 0 && (
              <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setFilterValues({})}>
                {labels.common.clearFilters}
              </button>
            )}
          </div>
        )}

        <div className="flex min-h-0 flex-1 flex-col border-t">
          {error ? (
            <ErrorState onRetry={onRetry} />
          ) : loading || rows === undefined ? (
            <LoadingSkeleton />
          ) : (
            <DataTable
              rows={visibleRows}
              columns={visibleColumns}
              getRowId={getRowId}
              rowHref={rowHref}
              selectable={selectable}
              groupBy={groupBy}
              defaultSort={defaultSort}
              empty={empty}
              rowClassName={rowClassName}
              className="flex-1"
            />
          )}
        </div>
      </div>
    </div>
  );
}
