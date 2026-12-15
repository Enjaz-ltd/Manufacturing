"use client";

import { LoadingSkeleton } from "@/components/common/states";
import { WorkCenterForm } from "@/components/manufacturing/work-center-form";
import { useData } from "@/lib/store/data";

export default function NewWorkCenter() {
  const ready = useData((s) => s.status === "ready");
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <WorkCenterForm />;
}
