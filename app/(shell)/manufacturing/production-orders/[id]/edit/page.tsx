"use client";

import { useParams } from "next/navigation";
import { LoadingSkeleton } from "@/components/common/states";
import { OrderForm } from "@/components/manufacturing/order-form";
import { RecordNotFound } from "@/components/manufacturing/not-found-state";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

export default function EditProductionOrder() {
  const { id } = useParams<{ id: string }>();
  const status = useData((s) => s.status);
  const order = useData((s) => s.productionOrders.find((o) => o.id === id));
  if (status !== "ready") return <div className="p-4"><LoadingSkeleton variant="document" /></div>;
  if (!order) return <RecordNotFound backHref="/manufacturing/production-orders" backLabel={labels.common.backToList} />;
  return <OrderForm key={order.id} original={order} />;
}
