"use client";

import { Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DateInput, FieldGrid, FormField } from "@/components/common/form-field";
import { Modal } from "@/components/common/modal";
import { MessageList } from "@/components/common/states";
import { JournalEntryView } from "@/components/documents/journal-entry-view";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TODAY } from "@/lib/clock";
import { lastMovementDate, previewClose } from "@/lib/engine/closing";
import { StockError } from "@/lib/engine/stock-docs";
import { formatAmount } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useCan } from "@/lib/store/session";
import { toJournalEntry, useClosingContext, useClosingWorld } from "@/lib/store/stock";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { cn } from "@/lib/utils";
import { ClosingSection, CostComparisonTable, OverheadLinesTable, SettlementView, VarianceTable, WipMovementTable } from "./closing-parts";

const K = labels.closings;
const D = K.dialog;

/** §8.1: conditions (✓/✗), warnings and the full preview of the closing before "إغلاق". */
export function CloseOrderDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const router = useRouter();
  const world = useClosingWorld();
  const ctx = useClosingContext();
  const close = useData((s) => s.closeProductionOrder);
  const allowed = useCan("Manufacturing.ProductionOrders.Close");
  const lk = useLookups();
  const [date, setDate] = useState(() => {
    const last = lastMovementDate(world, order.id);
    return last && last > TODAY ? last : TODAY;
  });
  const [notes, setNotes] = useState("");
  const preview = useMemo(() => (ctx ? previewClose(world, ctx, order.id, date) : null), [world, ctx, order.id, date]);
  const calc = preview?.calc;
  const account = lk.warehouses.get(order.receiptWarehouseId)?.inventoryAccount ?? "";

  const run = () => {
    try {
      const res = close(order.id, date, notes.trim());
      toast.success(D.closed(res.number, formatAmount(calc?.wipBeforeClose ?? 0)));
      router.push(`/manufacturing/closings/${res.id}`);
      onClose();
    } catch (e) {
      if (e instanceof StockError) toast.error(labels.confirmations.errorsTitle, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  const conditions = [...(preview?.conditions ?? []).map((c) => ({ label: D.conditionLabels[c.key], ok: c.ok, message: c.message })), { label: D.permission, ok: allowed, message: allowed ? null : labels.common.notAllowed }];

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="full"
      title={`${D.title} — ${order.number}`}
      description={K.subtitle}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {labels.common.cancel}
          </Button>
          <Button disabled={!allowed || !!preview?.errors.length || !calc} onClick={run}>
            {D.confirm}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <FieldGrid cols={2}>
            <FormField label={D.date} required>
              <DateInput value={date} onChange={setDate} />
            </FormField>
            <FormField label={K.fields.method}>
              <p className="flex h-9 items-center text-sm">{calc ? K.methods[calc.costMethod] : "—"}</p>
            </FormField>
          </FieldGrid>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{D.conditions}</h3>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {conditions.map((c) => (
                <li key={c.label} className="flex items-start gap-2 text-sm">
                  {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-success" /> : <X className="mt-0.5 size-4 shrink-0 text-danger" />}
                  <span className={cn(!c.ok && "text-danger")}>
                    {c.label}
                    {c.message && <span className="block text-xs">{c.message}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {preview && preview.warnings.length > 0 && <MessageList tone="warning" title={D.warnings} items={preview.warnings} />}

        {calc && (
          <>
            <div className="grid gap-5 xl:grid-cols-2">
              <ClosingSection title={K.docTabs.overhead}>
                <OverheadLinesTable lines={calc.actualOverheadLines} total={calc.actualOverhead} />
              </ClosingSection>
              <ClosingSection title={K.cost.title} aside={K.cost.targetHint(String(calc.targetQty))}>
                <CostComparisonTable rows={calc.costRows} />
              </ClosingSection>
            </div>
            <div className="grid gap-5 xl:grid-cols-2">
              <ClosingSection title={K.wip.title}>
                <WipMovementTable movements={calc.wipMovements} overhead={calc.actualOverhead} total={calc.wipBeforeClose} />
              </ClosingSection>
              <ClosingSection title={K.docTabs.variances}>
                <VarianceTable variances={calc.variances} total={calc.wipBeforeClose} />
              </ClosingSection>
            </div>
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{K.docTabs.settlement}</h3>
              <SettlementView settlement={calc.settlement} receiptWarehouseAccount={account} />
            </section>
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{D.journal}</h3>
              <JournalEntryView entry={toJournalEntry({ number: "—", date, ref: order.number, lines: calc.journalLines }, { id: "preview", type: "closing", number: "—", isCorrection: false }, lk.accounts, lk.costCenters)} />
            </section>
          </>
        )}

        <FormField label={D.notes}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
        </FormField>
      </div>
    </Modal>
  );
}
