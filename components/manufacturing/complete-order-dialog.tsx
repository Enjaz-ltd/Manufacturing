"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DateInput, FieldGrid, FormField } from "@/components/common/form-field";
import { Modal } from "@/components/common/modal";
import { SimpleTable } from "@/components/common/simple-table";
import { MessageList } from "@/components/common/states";
import { announce } from "@/components/inventory/announce";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TODAY } from "@/lib/clock";
import { openWorkOrders, previewComplete, type CompleteOptions } from "@/lib/engine/confirmation";
import { StockError, suggestBatchCode } from "@/lib/engine/stock-docs";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan } from "@/lib/store/session";
import { useConfContext, useConfWorld } from "@/lib/store/stock";
import type { ProductionOrder, QualityValues } from "@/lib/types/manufacturing";
import { QualityFields } from "./quality-fields";

const K = labels.confirmations.complete;

/** FC-1: preview of the documents, the quality forms they need and the product batch — then one action. */
export function CompleteOrderDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const router = useRouter();
  const world = useConfWorld();
  const ctx = useConfContext();
  const complete = useData((s) => s.completeProductionOrder);
  const allowed = useCan("Manufacturing.ProductionOrders.CompleteFully");
  const lk = useLookups();
  const product = lk.items.get(order.productItemId);
  const withForms = openWorkOrders(order).filter((w) => w.qualityFormId);
  const [date, setDate] = useState(TODAY);
  const [quality, setQuality] = useState<Record<number, QualityValues>>({});
  const [batch, setBatch] = useState(() => ({ code: suggestBatchCode(world, order), expiryDate: null as string | null }));
  const opts: CompleteOptions = { date, quality, batch: product?.tracking === "batch" ? batch : null };
  const key = JSON.stringify(opts);
  const preview = useMemo(() => (ctx ? previewComplete(world, ctx, order.id, opts) : null), [key, world, ctx, order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const errors = preview?.errors ?? [];

  const run = () => {
    try {
      const res = complete(order.id, opts);
      toast.success(K.done(res.related.length), { description: res.related.join("، ") });
      announce({ ...res, related: [] }, "post");
      onClose();
      router.refresh();
    } catch (e) {
      if (e instanceof StockError) toast.error(labels.confirmations.errorsTitle, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      title={`${K.title} — ${order.number}`}
      description={K.body}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {labels.common.cancel}
          </Button>
          <Button disabled={!allowed || errors.length > 0 || !preview?.result} onClick={run}>
            {K.confirm}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <FieldGrid cols={3}>
          <FormField label={labels.confirmations.fields.date} required>
            <DateInput value={date} onChange={setDate} />
          </FormField>
          {product?.tracking === "batch" && (
            <>
              <FormField label={K.batch} required>
                <Input value={batch.code} onChange={(e) => setBatch((b) => ({ ...b, code: e.target.value }))} dir="ltr" />
              </FormField>
              <FormField label={K.expiry}>
                <DateInput value={batch.expiryDate ?? ""} onChange={(d) => setBatch((b) => ({ ...b, expiryDate: d || null }))} />
              </FormField>
            </>
          )}
        </FieldGrid>

        {withForms.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{K.quality}</h3>
            {withForms.map((w) => {
              const form = lk.qualityForms.get(w.qualityFormId!);
              return form ? (
                <div key={w.seq} className="rounded-lg border p-3">
                  <p className="mb-2 text-xs text-muted-foreground">{w.seq} — {w.name}</p>
                  <QualityFields form={form} value={quality[w.seq] ?? null} onChange={(v) => setQuality((q) => ({ ...q, [w.seq]: v }))} requireAll />
                </div>
              ) : null;
            })}
          </section>
        )}

        {errors.length > 0 && <MessageList title={labels.confirmations.errorsTitle} items={errors} />}
        {preview?.result && preview.result.warnings.length > 0 && <MessageList tone="warning" items={preview.result.warnings} />}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{K.docs}</h3>
          <div className="rounded-lg border">
            <SimpleTable
              head={["#", labels.confirmations.fields.type, labels.confirmations.fields.amount]}
              align={["start", "start", "end"]}
              rows={(preview?.result?.docs ?? []).map((d, i) => [
                <span key="n" className="tabular-nums text-muted-foreground">{i + 1}</span>,
                <span key="k">{K.kinds[d.kind]}</span>,
                <span key="a" className="tabular-nums">{formatAmount(d.amount)}</span>,
              ])}
            />
          </div>
        </section>
      </div>
    </Modal>
  );
}
