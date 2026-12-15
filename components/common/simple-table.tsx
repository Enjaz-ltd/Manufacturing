import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Read-only compact table for detail tabs (equipment, staff, where-used …). */
export function SimpleTable({
  head,
  rows,
  align,
  className,
}: {
  head: ReactNode[];
  rows: ReactNode[][];
  /** Per-column alignment */
  align?: ("start" | "end" | "center")[];
  className?: string;
}) {
  const a = (i: number) => (align?.[i] === "end" ? "text-end" : align?.[i] === "center" ? "text-center" : "text-start");
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-[13px]">
        <thead className="bg-table-head text-xs text-muted-foreground">
          <tr className="border-b">
            {head.map((h, i) => (
              <th key={i} className={cn("px-3 py-2.5 font-medium whitespace-nowrap", a(i))}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0 hover:bg-accent/30">
              {r.map((c, j) => (
                <td key={j} className={cn("px-3 py-2", a(j))}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Small count pill used next to tab labels. */
export function TabCount({ n }: { n: number }) {
  return <span className="rounded-full bg-muted px-1.5 text-[10px] text-muted-foreground tabular-nums">{n}</span>;
}
