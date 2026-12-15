"use client";

import { useParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/common/states";
import { BomForm } from "@/components/manufacturing/bom-form";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

export default function EditBom() {
  const { id } = useParams<{ id: string }>();
  const ready = useData((s) => s.status === "ready");
  const bom = useData((s) => s.boms.find((b) => b.id === id));
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!bom) return <RecordNotFound backHref="/manufacturing/boms" backLabel={labels.common.backToList} />;
  return <BomForm key={bom.id} original={bom} />;
}
