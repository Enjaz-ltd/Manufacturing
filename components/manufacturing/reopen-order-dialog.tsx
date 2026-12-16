"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormField } from "@/components/common/form-field";
import { Modal } from "@/components/common/modal";
import { MessageList } from "@/components/common/states";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { reopenBlocker } from "@/lib/engine/closing";
import { StockError } from "@/lib/engine/stock-docs";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useCan } from "@/lib/store/session";
import { useClosingContext, useClosingWorld } from "@/lib/store/stock";
import type { ProductionOrderClosing } from "@/lib/types/manufacturing";

const R = labels.closings.reopen;

/** RO-1 / RO-2: a correction of the closing document; the order is produced again. */
export function ReopenOrderDialog({ closing, onClose }: { closing: ProductionOrderClosing; onClose: () => void }) {
  const router = useRouter();
  const world = useClosingWorld();
  const ctx = useClosingContext();
  const reopen = useData((s) => s.reopenProductionOrder);
  const allowed = useCan("Manufacturing.ProductionOrders.Reopen");
  const [reason, setReason] = useState("");
  const blocker = ctx ? reopenBlocker(world, ctx, closing.id) : null;

  const run = () => {
    try {
      const res = reopen(closing.id, reason.trim());
      toast.success(R.done(res.number));
      router.push(`/manufacturing/production-orders/${closing.productionOrderId}`);
      onClose();
    } catch (e) {
      if (e instanceof StockError) toast.error(labels.confirmations.errorsTitle, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={R.title}
      description={R.body(closing.number)}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {labels.common.cancel}
          </Button>
          <Button variant="destructive" disabled={!allowed || !!blocker} onClick={run}>
            {R.action}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {blocker && <MessageList items={[blocker]} />}
        <FormField label={R.reason}>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
        </FormField>
      </div>
    </Modal>
  );
}
