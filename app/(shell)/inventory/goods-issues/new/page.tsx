"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/common/states";
import { IssueForm } from "@/components/inventory/issue-form";
import { useData } from "@/lib/store/data";

function NewIssue() {
  const orderId = useSearchParams().get("order");
  const ready = useData((s) => s.status === "ready" && !!s.settings);
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <IssueForm orderId={orderId} />;
}

export default function NewGoodsIssue() {
  return (
    <Suspense fallback={<div className="p-4"><LoadingSkeleton variant="document" /></div>}>
      <NewIssue />
    </Suspense>
  );
}
