import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/common/states";
import { buttonVariants } from "@/components/ui/button";
import { labels } from "@/lib/i18n/labels";

export function RecordNotFound({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  return (
    <div className="p-4">
      <EmptyState
        icon={SearchX}
        title={labels.common.notFound}
        body={labels.common.notFoundBody}
        action={
          <Link href={backHref} className={buttonVariants({ variant: "outline" })}>
            {backLabel}
          </Link>
        }
      />
    </div>
  );
}
