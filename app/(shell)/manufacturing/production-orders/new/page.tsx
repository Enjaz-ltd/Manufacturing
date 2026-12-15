"use client";

import { LoadingSkeleton } from "@/components/common/states";
import { OrderForm } from "@/components/manufacturing/order-form";
import { useData } from "@/lib/store/data";

export default function NewProductionOrder() {
  const ready = useData((s) => s.status === "ready" && !!s.settings);
  if (!ready) return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  return <OrderForm />;
}
