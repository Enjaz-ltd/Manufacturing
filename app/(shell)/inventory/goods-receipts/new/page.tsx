"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/common/states";
import { OtherReceiptForm } from "@/components/inventory/other-receipt-form";
import { ReceiptForm } from "@/components/inventory/receipt-form";
import { ReturnForm } from "@/components/inventory/return-form";
import { useData } from "@/lib/store/data";

function NewReceipt() {
  const params = useSearchParams();
  const kind = params.get("kind") ?? "production";
  const orderId = params.get("order");
  const ready = useData((s) => s.status === "ready" && !!s.settings);
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (kind === "other") return <OtherReceiptForm />;
  if (kind === "return") return <ReturnForm key={orderId} orderId={orderId} />;
  return <ReceiptForm key={orderId} orderId={orderId} />;
}

export default function NewGoodsReceipt() {
  return (
    <Suspense fallback={<div className="p-4"><LoadingSkeleton variant="document" /></div>}>
      <NewReceipt />
    </Suspense>
  );
}
