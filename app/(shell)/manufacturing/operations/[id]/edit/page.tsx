"use client";

import { useParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/common/states";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { OperationForm } from "@/components/manufacturing/operation-form";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

export default function EditOperation() {
  const { id } = useParams<{ id: string }>();
  const ready = useData((s) => s.status === "ready");
  const op = useData((s) => s.operations.find((o) => o.id === id));
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!op) return <RecordNotFound backHref="/manufacturing/operations" backLabel={labels.common.backToList} />;
  return <OperationForm key={op.id} original={op} />;
}
