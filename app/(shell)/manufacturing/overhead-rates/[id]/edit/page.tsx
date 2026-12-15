"use client";

import { useParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/common/states";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OverheadRateForm } from "@/components/manufacturing/overhead-rate-form";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

export default function EditOverheadRate() {
  const { id } = useParams<{ id: string }>();
  const ready = useData((s) => s.status === "ready");
  const op = useData((s) => s.overheadRates.find((o) => o.id === id));
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!op) return <RecordNotFound backHref="/manufacturing/overhead-rates" backLabel={labels.common.backToList} />;
  return <OverheadRateForm key={op.id} original={op} />;
}
