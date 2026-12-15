"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Construction } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { labels } from "@/lib/i18n/labels";
import { findNav } from "@/lib/navigation";
import { Breadcrumbs } from "./breadcrumbs";

export function ComingSoon() {
  const pathname = usePathname();
  const { group, leaf } = findNav(pathname);
  const title = leaf?.label ?? group?.label ?? labels.common.comingSoon;
  return (
    <div className="flex flex-1 flex-col gap-4 p-4">
      <Breadcrumbs />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card p-10 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-muted">
          <Construction className="size-7 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-semibold">
          {title} — {labels.common.comingSoon}
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">{labels.common.comingSoonBody}</p>
        <Link href="/manufacturing" className={buttonVariants({ size: "sm" })}>
          {labels.common.backToManufacturing}
        </Link>
      </div>
    </div>
  );
}
