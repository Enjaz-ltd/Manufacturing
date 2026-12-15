"use client";

import { Columns3, ListPlus, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { EmptyState } from "@/components/common/states";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

export interface LineColumn<T> {
  id: string;
  header: ReactNode;
  /** Read-only render */
  cell: (row: T, index: number) => ReactNode;
  /** Editable render (falls back to `cell`) */
  edit?: (row: T, index: number, update: (patch: Partial<T>) => void) => ReactNode;
  align?: "start" | "end" | "center";
  width?: string;
  sum?: (row: T) => number;
  sumFormat?: (n: number) => ReactNode;
  hideable?: boolean;
  hidden?: boolean;
  required?: boolean;
}

const alignClass = { start: "text-start", end: "text-end", center: "text-center" };

/**
 * Editable document lines grid (as in the screenshot: "#" column, header row,
 * "+ إضافة سطر" and "اختيار من القائمة" under the rows, column chooser at the end).
 */
export function LinesGrid<T>({
  rows,
  columns,
  getRowId,
  onChange,
  onAdd,
  onPick,
  readOnly,
  numbered = true,
  canRemove,
  rowClassName,
  renderSubRow,
  empty,
  showTotals,
  className,
}: {
  rows: T[];
  columns: LineColumn<T>[];
  getRowId: (row: T, index: number) => string;
  onChange?: (rows: T[]) => void;
  onAdd?: () => void;
  onPick?: () => void;
  readOnly?: boolean;
  numbered?: boolean;
  canRemove?: (row: T) => boolean;
  rowClassName?: (row: T) => string | undefined;
  /** Optional expandable content under a row (e.g. substitutes) */
  renderSubRow?: (row: T, index: number) => ReactNode;
  empty?: ReactNode;
  showTotals?: boolean;
  className?: string;
}) {
  const [hidden, setHidden] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(columns.filter((c) => c.hidden).map((c) => [c.id, true])),
  );
  const cols = columns.filter((c) => !hidden[c.id]);
  const editable = !readOnly && !!onChange;
  const hasSums = showTotals ?? cols.some((c) => c.sum);

  const update = (i: number) => (patch: Partial<T>) => {
    if (!onChange) return;
    const next = rows.slice();
    next[i] = { ...next[i], ...patch };
    onChange(next);
  };

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              {numbered && <th className="w-10 px-3 py-2.5 text-start font-medium">#</th>}
              {cols.map((c) => (
                <th key={c.id} style={{ width: c.width, minWidth: c.width }} className={cn("px-2 py-2.5 font-medium whitespace-nowrap", alignClass[c.align ?? "start"])}>
                  {c.header}
                  {c.required && editable && <span className="text-danger">*</span>}
                </th>
              ))}
              <th className="w-10 px-2 py-2">
                {columns.some((c) => c.hideable !== false) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger className="inline-flex size-6 items-center justify-center rounded hover:bg-accent" aria-label={labels.common.columns}>
                      <Columns3 className="size-3.5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
                      {columns
                        .filter((c) => c.hideable !== false)
                        .map((c) => (
                          <DropdownMenuCheckboxItem key={c.id} checked={!hidden[c.id]} onCheckedChange={(on) => setHidden((h) => ({ ...h, [c.id]: !on }))}>
                            {c.header}
                          </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !editable && (
              <tr>
                <td colSpan={cols.length + 2}>{empty ?? <EmptyState title={labels.common.none} body={null} />}</td>
              </tr>
            )}
            {rows.map((r, i) => {
              const sub = renderSubRow?.(r, i);
              return (
                <RowFragment key={getRowId(r, i)}>
                  <tr className={cn("border-b hover:bg-accent/30", rowClassName?.(r))}>
                    {numbered && <td className="px-3 py-1.5 text-xs text-muted-foreground tabular-nums">{i + 1}</td>}
                    {cols.map((c) => (
                      <td key={c.id} className={cn("px-2 py-1.5 align-middle", alignClass[c.align ?? "start"])}>
                        {editable && c.edit ? c.edit(r, i, update(i)) : c.cell(r, i)}
                      </td>
                    ))}
                    <td className="px-2 py-1.5">
                      {editable && (canRemove?.(r) ?? true) && (
                        <button
                          type="button"
                          aria-label={labels.common.remove}
                          className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-danger-soft hover:text-danger"
                          onClick={() => onChange!(rows.filter((_, j) => j !== i))}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                  {sub && (
                    <tr className="border-b bg-surface/60">
                      <td colSpan={cols.length + 2} className="px-3 py-2">
                        {sub}
                      </td>
                    </tr>
                  )}
                </RowFragment>
              );
            })}
          </tbody>
          {hasSums && rows.length > 0 && (
            <tfoot className="bg-table-head font-semibold">
              <tr>
                {numbered && <td />}
                {cols.map((c, i) => (
                  <td key={c.id} className={cn("px-2 py-2 tabular-nums", alignClass[c.align ?? "start"])}>
                    {c.sum ? (c.sumFormat ?? formatAmount)(rows.reduce((s, r) => s + (c.sum!(r) || 0), 0)) : i === 0 ? labels.common.total : null}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {editable && (onAdd || onPick) && (
        <div className="flex items-center gap-4 px-3 py-2.5 text-xs">
          {onAdd && (
            <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <Plus className="size-3.5" />
              {labels.common.addLine}
            </button>
          )}
          {onPick && (
            <button type="button" onClick={onPick} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
              <ListPlus className="size-3.5" />
              {labels.common.pickFromList}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function RowFragment({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Compact inline input for grid cells. */
export function CellInput(props: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const { className, invalid, ...rest } = props;
  return (
    <input
      {...rest}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-7 w-full min-w-16 rounded-md border border-transparent bg-transparent px-1.5 text-[13px] outline-none hover:border-input focus:border-ring focus:bg-background aria-invalid:border-destructive",
        className,
      )}
    />
  );
}
