"use client";

import { toast } from "sonner";
import { labels } from "@/lib/i18n/labels";
import { useData, type StockActionResult } from "@/lib/store/data";
import { reservedOrderNumbers } from "@/lib/store/stock";

const L = labels.inventory;

/** Toasts after a stock document: posted number, related documents, warnings and automatic reservations (RS-1). */
export function announce(res: StockActionResult, kind: "post" | "correct" = "post") {
  const related = res.related.length ? ` — ${L.withBackflush(res.related.join("، "))}` : "";
  toast.success((kind === "post" ? L.posted : L.corrected)(res.number) + related);
  for (const w of res.warnings) toast.warning(w);
  const orders = useData.getState().productionOrders;
  const { gained, lost } = reservedOrderNumbers(res.moves, (id) => orders.find((o) => o.id === id)?.number);
  if (gained.length) toast.info(L.autoReserved(gained.join("، ")));
  if (lost.length) toast.warning(L.reservationTaken(lost.join("، ")));
}
