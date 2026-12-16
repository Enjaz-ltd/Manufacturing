"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/common/states";
import { ConfirmationForm } from "@/components/manufacturing/confirmation-form";
import { useData } from "@/lib/store/data";

function NewConfirmation() {
  const params = useSearchParams();
  const seq = params.get("seq");
  const ready = useData((s) => s.status === "ready" && !!s.settings);
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <ConfirmationForm orderId={params.get("order")} seq={seq ? Number(seq) : null} />;
}

export default function NewConfirmationPage() {
  return (
    <Suspense fallback={<div className="p-4"><LoadingSkeleton variant="document" /></div>}>
      <NewConfirmation />
    </Suspense>
  );
}
