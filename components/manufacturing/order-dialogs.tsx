"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { DocAction } from "@/components/documents/document-layout";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { orderActions } from "./order-actions";

/** Actions of the order detail with their dialogs. */
export function useOrderActions(order: ProductionOrder | undefined): { primary?: DocAction; menu: DocAction[]; dialogs: ReactNode } {
  const router = useRouter();
  const { primary, menu } = orderActions(order, {}, router);
  return { primary, menu, dialogs: null };
}
