"use client";

import { useParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/common/states";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { WorkCenterForm } from "@/components/manufacturing/work-center-form";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

export default function EditWorkCenter() {
  const { id } = useParams<{ id: string }>();
  const ready = useData((s) => s.status === "ready");
  const wc = useData((s) => s.workCenters.find((w) => w.id === id));
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!wc) return <RecordNotFound backHref="/manufacturing/work-centers" backLabel={labels.common.backToList} />;
  return <WorkCenterForm key={wc.id} original={wc} />;
}
