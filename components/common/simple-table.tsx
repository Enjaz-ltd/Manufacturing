"use client";

import { ChevronDown, ChevronLeft } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Read-only compact table for detail tabs (equipment, staff, where-used …). */
export function SimpleTable({
  head,
  rows,
  align,
  className,
  expand,
  foot,
  rowClassName,
}: {
  head: ReactNode[];
  rows: ReactNode[][];
  /** Per-column alignment */
  align?: ("start" | "end" | "center")[];
  className?: string;
  /** Optional detail shown under a row when it is expanded (null = not expandable) */
  expand?: (rowIndex: number) => ReactNode | null;
  /** Totals row */
  foot?: ReactNode[];
  rowClassName?: (rowIndex: number) => string | undefined;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const a = (i: number) => (align?.[i] === "end" ? "text-end" : align?.[i] === "center" ? "text-center" : "text-start");
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-[13px]">
        <thead className="bg-table-head text-xs text-muted-foreground">
          <tr className="border-b">
            {expand && <th className="w-8" />}
            {head.map((h, i) => (
              <th key={i} className={cn("px-3 py-2.5 font-medium whitespace-nowrap", a(i))}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const detail = expand?.(i) ?? null;
            const isOpen = !!detail && !!open[i];
            return (
              <Fragment key={i}>
                <tr className={cn("border-b last:border-0 hover:bg-accent/30", isOpen && "border-b-0 bg-accent/20", rowClassName?.(i))}>
                  {expand && (
                    <td className="ps-2">
                      {detail && (
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                          onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                          aria-expanded={isOpen}
                        >
                          {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
                        </button>
                      )}
                    </td>
                  )}
                  {r.map((c, j) => (
                    <td key={j} className={cn("px-3 py-2", a(j))}>
                      {c}
                    </td>
                  ))}
                </tr>
                {isOpen && (
                  <tr className="border-b bg-accent/20">
                    <td colSpan={r.length + 1} className="px-3 pb-3 ps-10">
                      {detail}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
        {foot && (
          <tfoot className="border-t bg-table-head font-semibold">
            <tr>
              {expand && <td />}
              {foot.map((c, j) => (
                <td key={j} className={cn("px-3 py-2", a(j))}>
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** Small count pill used next to tab labels. */
export function TabCount({ n }: { n: number }) {
  return <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground tabular-nums">{n}</span>;
}
