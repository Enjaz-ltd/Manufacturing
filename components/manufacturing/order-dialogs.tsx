"use client";

import { useRouter } from "next/navigation";
import { AlertTriangle, GitBranch } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { NumberInput } from "@/components/common/form-field";
import { ConfirmDialog, Modal } from "@/components/common/modal";
import { SimpleTable } from "@/components/common/simple-table";
import { SearchableSelect } from "@/components/common/searchable-select";
import type { DocAction } from "@/components/documents/document-layout";
import { Button } from "@/components/ui/button";
import { TODAY } from "@/lib/clock";
import { defaultActiveBom } from "@/lib/engine/explode";
import { cancelImpact } from "@/lib/engine/orders";
import { buildSnapshot, releaseBlocker, semiLines, simulateRelease, type ReleaseMeta } from "@/lib/engine/release";
import { lineShortage, previewUnreserve } from "@/lib/engine/reservation";
import { formatAmount, formatQty, formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { useLookups } from "@/lib/store/lookups";
import { useReleaseContext } from "@/lib/store/orders";
import type { ProductionOrder } from "@/lib/types/manufacturing";
import { orderActions } from "./order-actions";
import { CompleteOrderDialog } from "./complete-order-dialog";
import { CloseOrderDialog } from "./close-order-dialog";
import { ReopenOrderDialog } from "./reopen-order-dialog";
import { liveClosing, reopenBlocker } from "@/lib/engine/closing";
import { OrderStatusBadge } from "./order-badges";

const L = labels.productionOrders;
const D = L.dialogs;

type Open = null | "release" | "cancel" | "unreserve" | "shortage" | "delete" | "complete" | "close" | "reopen";

/** Actions of the order detail with their dialogs. */
export function useOrderActions(order: ProductionOrder | undefined): { primary?: DocAction; menu: DocAction[]; dialogs: ReactNode } {
  const router = useRouter();
  const state = useData();
  const ctx = useReleaseContext();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const blocker = order && ctx && order.status === "draft" ? releaseBlocker(order, ctx) : null;
  const closing = order?.status === "closed" ? liveClosing(state, order.id) : null;
  const { primary, menu } = orderActions(
    order,
    {
      release: () => {
        if (blocker || !order || !ctx) return;
        // PO-5: no semi-finished line → release directly, without the dialog.
        const bom = ctx.boms.find((b) => b.id === order.bomId)!;
        if (semiLines(buildSnapshot(order, bom, ctx), state.productionOrders, ctx).length) return setOpen("release");
        state.releaseProductionOrder(order.id, {});
        toast.success(D.released);
      },
      cancel: () => setOpen("cancel"),
      remove: () => setOpen("delete"),
      unreserve: () => setOpen("unreserve"),
      reserve: () => {
        state.reserveProductionOrder(order!.id);
        toast.success(D.reserved);
      },
      shortage: () => setOpen("shortage"),
      complete: () => setOpen("complete"),
      close: () => setOpen("close"),
      reopen: closing ? () => setOpen("reopen") : undefined,
      reopenBlocker: closing && state.reference ? reopenBlocker({ closings: state.closings, orders: state.productionOrders }, { periods: state.reference.periods }, closing.id) : null,
    },
    router,
  );
  // PO-17 blockers on release
  const primaryWithReason = primary && primary.key === "release" && blocker ? { ...primary, disabledReason: blocker } : primary;

  if (!order || !ctx) return { primary: primaryWithReason, menu, dialogs: null };
  return {
    primary: primaryWithReason,
    menu,
    dialogs: (
      <>
        {open === "release" && <ReleaseDialog order={order} onClose={close} />}
        {open === "cancel" && <CancelDialog order={order} onClose={close} />}
        {open === "unreserve" && <UnreserveDialog order={order} onClose={close} />}
        {open === "shortage" && <ShortageDialog order={order} onClose={close} />}
        {open === "complete" && <CompleteOrderDialog order={order} onClose={close} />}
        {open === "close" && <CloseOrderDialog order={order} onClose={close} />}
        {open === "reopen" && closing && <ReopenOrderDialog closing={closing} onClose={close} />}
        <ConfirmDialog
          open={open === "delete"}
          onOpenChange={(o) => !o && close()}
          title={D.deleteTitle(order.number)}
          description={D.deleteBody}
          confirmLabel={labels.common.delete}
          destructive
          onConfirm={() => {
            state.deleteOrder(order.id);
            toast.success(L.deleted);
            router.push("/manufacturing/production-orders");
          }}
        />
      </>
    ),
  };
}

const previewMeta = (): ReleaseMeta => {
  let n = 0;
  return { date: TODAY, at: `${TODAY}T00:00:00`, by: "", newId: () => `preview-${++n}`, nextNumber: () => D.newSubOrder };
};

/** PO-5: explosion preview, editable sub-order quantities, reservation and cost summary. */
function ReleaseDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const ctx = useReleaseContext()!;
  const orders = useData((s) => s.productionOrders);
  const release = useData((s) => s.releaseProductionOrder);
  const lk = useLookups();
  const bom = ctx.boms.find((b) => b.id === order.bomId)!;
  const semis = useMemo(() => semiLines(buildSnapshot(order, bom, ctx), orders, ctx), [order, bom, ctx, orders]);
  const [subQtys, setSubQtys] = useState<Record<string, number>>(() => Object.fromEntries(semis.map((s) => [s.lineId, s.suggested])));
  const sim = useMemo(() => simulateRelease(orders, order.id, ctx, previewMeta(), subQtys), [orders, order.id, ctx, subQtys]);
  const name = (id: string) => lk.items.get(id)?.name ?? id;
  const unit = (id: string) => lk.uoms.get(id)?.name ?? "";
  const r = sim.order;
  const invalid = semis.some((s) => subQtys[s.lineId] < 0 || subQtys[s.lineId] > s.required);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      size="xl"
      title={D.releaseTitle(order.number)}
      description={D.releaseBody}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {labels.common.cancel}
          </Button>
          <Button
            disabled={invalid}
            onClick={() => {
              const created = release(order.id, subQtys);
              toast.success(created.length ? D.releasedWithSubs(created.length) : D.released);
              onClose();
            }}
          >
            {L.actions.release}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {semis.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{D.semiTitle}</h3>
            <p className="text-xs text-muted-foreground">{D.semiHint}</p>
            <div className="rounded-lg border">
              <SimpleTable
                head={[D.semi, D.required, D.available, D.fromStock, D.subOrder]}
                align={["start", "end", "end", "end", "end"]}
                rows={semis.map((s) => {
                  const q = subQtys[s.lineId] ?? 0;
                  return [
                    <span key="n" className="font-medium">{name(s.itemId)}</span>,
                    <span key="r" className="tabular-nums">{formatQty(s.required)} {unit(s.uomId)}</span>,
                    <span key="a" className="tabular-nums">{formatQty(s.available)}</span>,
                    <span key="f" className="tabular-nums">{formatQty(Math.min(s.available, Math.max(0, s.required - q)))}</span>,
                    <div key="q" className="ms-auto w-32">
                      <NumberInput value={q} onChange={(v) => setSubQtys((m) => ({ ...m, [s.lineId]: Math.min(s.required, Math.max(0, v ?? 0)) }))} decimals={3} min={0} invalid={q > s.required} />
                    </div>,
                  ];
                })}
              />
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{D.reservationTitle}</h3>
          <div className="rounded-lg border">
            <SimpleTable
              head={[L.comp.item, L.comp.planned, L.comp.reserved, D.waiting]}
              align={["start", "end", "end", "end"]}
              rows={r.components.map((l) => [
                <span key="n">
                  {name(l.itemId)}
                  {l.fromPhantom.length > 0 && <span className="ms-2 text-[11px] text-violet">{L.comp.fromPhantom(l.fromPhantom.join(" › "))}</span>}
                </span>,
                <span key="p" className="tabular-nums">{formatQty(l.plannedQty)} {unit(l.uomId)}</span>,
                <span key="r" className="tabular-nums">{formatQty(l.reservedQty)}</span>,
                <span key="w" className={l.plannedQty - l.reservedQty > 0 ? "tabular-nums text-warning" : "tabular-nums text-muted-foreground"}>{formatQty(l.plannedQty - l.reservedQty)}</span>,
              ])}
            />
          </div>
        </section>

        {sim.subOrders.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{D.subOrdersTitle}</h3>
            <ul className="space-y-1 text-sm">
              {sim.subOrders.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <GitBranch className="size-3.5 text-muted-foreground" />
                  {name(c.productItemId)} — {formatQty(c.qty)} {unit(c.uomId)} · {lk.warehouses.get(c.receiptWarehouseId)?.code} · {formatAmount(c.plannedCost?.totals.total)} ({formatUnitCost(c.plannedCost?.unitCost)})
                  <OrderStatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="grid gap-3 rounded-lg border bg-muted/40 p-3 text-sm sm:grid-cols-4">
          <Stat label={L.cost.materials} value={formatAmount(r.plannedCost?.totals.materials)} />
          <Stat label={D.resources} value={formatAmount((r.plannedCost?.totals.labor ?? 0) + (r.plannedCost?.totals.machine ?? 0))} />
          <Stat label={D.overhead} value={formatAmount(r.plannedCost?.totals.overhead)} />
          <Stat label={L.cost.total} value={`${formatAmount(r.plannedCost?.totals.total)} · ${formatUnitCost(r.plannedCost?.unitCost)}`} strong />
        </section>
        <p className="text-xs text-muted-foreground">{L.cost.noPosting}</p>
      </div>
    </Modal>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={strong ? "font-semibold tabular-nums" : "tabular-nums"}>{value}</div>
    </div>
  );
}

/** PO-14 with warnings about sub-orders. */
function CancelDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const orders = useData((s) => s.productionOrders);
  const cancel = useData((s) => s.cancelProductionOrder);
  const impact = useMemo(() => cancelImpact(orders, order.id), [orders, order.id]);
  const num = (id: string) => orders.find((o) => o.id === id)?.number ?? id;
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={D.cancelTitle(order.number)}
      description={order.status === "draft" ? D.cancelDraftBody : D.cancelBody}
      confirmLabel={L.actions.cancel}
      destructive
      onConfirm={() => {
        cancel(order.id);
        toast.success(D.cancelled);
      }}
    >
      {(impact.cancelled.length > 0 || impact.detached.length > 0) && (
        <div className="space-y-1 rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs text-warning">
          {impact.cancelled.length > 0 && <div>{D.subCancelled(impact.cancelled.map(num).join("، "))}</div>}
          {impact.detached.length > 0 && (
            <div className="flex items-start gap-1">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              {D.subDetached(impact.detached.map(num).join("، "))}
            </div>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}

/** RS-6 with who benefits. */
function UnreserveDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const orders = useData((s) => s.productionOrders);
  const balances = useData((s) => s.balances);
  const unreserve = useData((s) => s.unreserveProductionOrder);
  const lk = useLookups();
  const moves = useMemo(() => previewUnreserve(orders, balances, order.id), [orders, balances, order.id]);
  const held = order.components.filter((l) => l.reservedQty > 0);
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={D.unreserveTitle(order.number)}
      description={D.unreserveBody}
      confirmLabel={L.actions.unreserve}
      onConfirm={() => {
        unreserve(order.id);
        toast.success(D.unreserved);
      }}
    >
      <div className="space-y-2 text-xs">
        <div className="font-medium">{D.freed}</div>
        {held.length ? (
          <ul className="space-y-0.5 text-muted-foreground">
            {held.map((l) => (
              <li key={l.id}>
                {lk.items.get(l.itemId)?.name}: {formatQty(l.reservedQty)} {lk.uoms.get(l.uomId)?.name}
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-muted-foreground">{D.nothingHeld}</div>
        )}
        <div className="pt-1 font-medium">{D.beneficiaries}</div>
        {moves.length ? (
          <ul className="space-y-0.5 text-muted-foreground">
            {moves.map((m) => (
              <li key={m.lineId}>
                {orders.find((o) => o.id === m.orderId)?.number} — {lk.items.get(m.itemId)?.name}: {formatQty(m.qty)}
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-muted-foreground">{D.noBeneficiaries}</div>
        )}
      </div>
    </ConfirmDialog>
  );
}

/** PO-16 on a semi-finished line. */
function ShortageDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const ctx = useReleaseContext()!;
  const orders = useData((s) => s.productionOrders);
  const create = useData((s) => s.createShortageSubOrder);
  const lk = useLookups();
  const lines = order.components.filter((l) => defaultActiveBom(ctx.boms, l.itemId)?.type === "manufacture");
  const [lineId, setLineId] = useState<string | null>(lines[0]?.id ?? null);
  const line = lines.find((l) => l.id === lineId);
  const shortage = line ? lineShortage(order, line, orders, ctx.items) : 0;
  const [qty, setQty] = useState<number | null>(null);
  const value = qty ?? shortage;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={D.shortageTitle(order.number)}
      description={D.shortageBody}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {labels.common.cancel}
          </Button>
          <Button
            disabled={!line || !(value > 0)}
            onClick={() => {
              const created = create(order.id, line!.id, value);
              toast.success(D.subCreated(created.length));
              onClose();
            }}
          >
            {L.actions.shortageSub}
          </Button>
        </>
      }
    >
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{D.noSemi}</p>
      ) : (
        <div className="space-y-3 text-sm">
          <SearchableSelect
            value={lineId}
            onChange={(v) => {
              setLineId(v);
              setQty(null);
            }}
            options={lines.map((l) => ({ value: l.id, label: lk.items.get(l.itemId)?.name ?? l.itemId }))}
          />
          {line && (
            <>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <Stat label={L.comp.remaining} value={formatQty(line.plannedQty - line.issuedQty + line.returnedQty)} />
                <Stat label={L.comp.reserved} value={formatQty(line.reservedQty)} />
                <Stat label={L.comp.shortage} value={formatQty(shortage)} strong />
              </div>
              <div className="w-40">
                <NumberInput value={value} onChange={(v) => setQty(v ?? 0)} decimals={3} min={0} suffix={lk.uoms.get(line.uomId)?.name} />
              </div>
              {shortage === 0 && <p className="text-xs text-muted-foreground">{D.noShortage}</p>}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
