"use client";

import { LoadingSkeleton } from "@/components/common/states";
import { BomForm } from "@/components/manufacturing/bom-form";
import { useData } from "@/lib/store/data";

export default function NewBom() {
  const ready = useData((s) => s.status === "ready");
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <BomForm />;
}
