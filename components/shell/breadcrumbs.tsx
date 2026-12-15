"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Fragment } from "react";
import { navTrail } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export interface Crumb {
  label: string;
  href?: string;
}

/**
 * Breadcrumbs as in the screenshots ("المبيعات › فاتورة المبيعات › مستند جديد").
 * Defaults to the navigation trail for the current path; `extra` appends crumbs
 * (e.g. a document number); `items` replaces the trail entirely.
 */
export function Breadcrumbs({ extra, items, className }: { extra?: Crumb[]; items?: Crumb[]; className?: string }) {
  const pathname = usePathname();
  const trail = items ?? [...navTrail(pathname), ...(extra ?? [])];
  return (
    <nav aria-label="breadcrumb" className={cn("flex items-center gap-1 text-xs text-muted-foreground", className)}>
      {trail.map((c, i) => {
        const last = i === trail.length - 1;
        return (
          <Fragment key={`${c.label}-${i}`}>
            {i > 0 && <ChevronLeft className="size-3 opacity-60" />}
            {c.href && !last ? (
              <Link href={c.href} className="hover:text-foreground">
                {c.label}
              </Link>
            ) : (
              <span className={cn(last && "text-foreground/80")}>{c.label}</span>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}
