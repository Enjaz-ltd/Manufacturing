"use client";

import { LoadingSkeleton } from "@/components/common/states";
import { OverheadRateForm } from "@/components/manufacturing/overhead-rate-form";
import { useData } from "@/lib/store/data";

export default function NewOverheadRate() {
  const ready = useData((s) => s.status === "ready");
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <OverheadRateForm />;
}
