"use client";

import { useState } from "react";
import { NumberInput } from "@/components/common/form-field";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { batchAvailable, candidateBatches } from "@/lib/engine/batches";
import { formatDate, formatQty } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import type { Batch, BatchUse } from "@/lib/types/inventory";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import type { Item } from "@/lib/types/reference";
import { cn } from "@/lib/utils";
import { BatchStateBadge, batchState } from "./stock-badges";

const L = labels.inventory;

/**
 * GI-5: the suggested batches of one line, editable. Expired, locked and fully held batches are shown
 * but cannot be taken. "تلقائي" returns the line to automatic picking.
 */
export function BatchDialog({
  open,
  onOpenChange,
  item,
  warehouseId,
  qty,
  unit,
  value,
  batches,
  orders,
  orderId,
  pinnedBatchId,
  date,
  onApply,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: Item;
  warehouseId: string;
  /** Base quantity the line needs */
  qty: number;
  unit: string;
  /** Current uses (suggested or chosen) */
  value: BatchUse[];
  batches: Batch[];
  orders: ProductionOrder[];
  orderId: string;
  pinnedBatchId?: string | null;
  date: string;
  /** null = automatic */
  onApply: (uses: BatchUse[] | null) => void;
}) {
  const [draft, setDraft] = useState<Record<string, number>>(() => Object.fromEntries(value.map((u) => [u.batchId, u.qty])));
  const list = candidateBatches(batches, item, warehouseId, pinnedBatchId);
  const total = Object.values(draft).reduce((s, n) => s + (n || 0), 0);
  const diff = Math.round((qty - total) * 1e6) / 1e6;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={L.batchesTitle(item.name)}
      description={L.batchesHint}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className={cn("text-sm tabular-nums", Math.abs(diff) > 1e-6 ? "text-danger" : "text-success")}>
            {formatQty(total)} / {formatQty(qty)} {unit}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => { onApply(null); onOpenChange(false); }}>
              {L.autoBatches}
            </Button>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {labels.common.cancel}
            </Button>
            <Button
              onClick={() => {
                onApply(Object.entries(draft).filter(([, n]) => n > 1e-9).map(([batchId, n]) => ({ batchId, qty: n })));
                onOpenChange(false);
              }}
            >
              {labels.common.confirm}
            </Button>
          </div>
        </div>
      }
    >
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="px-3 py-2 text-start font-medium">{L.fields.batchCode}</th>
              <th className="px-3 py-2 text-start font-medium">{L.fields.expiryDate}</th>
              <th className="px-3 py-2 text-start font-medium">{L.fields.status}</th>
              <th className="px-3 py-2 text-end font-medium">{L.fields.onHand}</th>
              <th className="px-3 py-2 text-end font-medium">{L.fields.available}</th>
              <th className="w-36 px-3 py-2 text-end font-medium">{L.fields.qty}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((b) => {
              const avail = batchAvailable(b, orders, date, orderId);
              const st = batchState(b, date);
              return (
                <tr key={b.id} className={cn("border-b last:border-0", avail <= 1e-9 && "text-muted-foreground")}>
                  <td className="px-3 py-1.5 font-mono text-xs" dir="ltr">{b.code}</td>
                  <td className="px-3 py-1.5 tabular-nums">{b.expiryDate ? formatDate(b.expiryDate) : "—"}</td>
                  <td className="px-3 py-1.5"><BatchStateBadge status={st} /></td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{formatQty(b.qty)}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{formatQty(avail)}</td>
                  <td className="px-3 py-1.5">
                    <NumberInput value={draft[b.id] ?? null} min={0} disabled={avail <= 1e-9 && !draft[b.id]} onChange={(n) => setDraft((d) => ({ ...d, [b.id]: n ?? 0 }))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
