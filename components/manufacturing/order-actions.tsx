"use client";

import { ArchiveRestore, Ban, CheckCheck, ClipboardCheck, GitBranchPlus, Lock, LockOpen, PackageCheck, PackageMinus, PackagePlus, Pencil, Rocket, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { DocAction } from "@/components/documents/document-layout";
import { isOpen } from "@/lib/engine/reservation";
import { labels } from "@/lib/i18n/labels";
import type { ProductionOrder } from "@/lib/types/manufacturing";

const A = labels.productionOrders.actions;

/** Any execution movement on the order (issues, receipts, confirmations) — PO-14/PO-15. */
export const hasMovements = (o: ProductionOrder) =>
  o.receivedQty > 0 || o.components.some((l) => l.issuedQty > 0) || o.workOrders.some((w) => w.status === "done" || w.actual.runH > 0);

/** PO-18: manual lines not fully issued */
export const hasManualToIssue = (o: ProductionOrder) => o.components.some((l) => l.issueMethod === "manual" && l.issuedQty < l.plannedQty);

export interface OrderActionHandlers {
  release?: () => void;
  cancel?: () => void;
  remove?: () => void;
  unreserve?: () => void;
  reserve?: () => void;
  shortage?: () => void;
}

/**
 * Buttons by status and role (spec §3, §5). Execution actions of later modules are shown disabled.
 */
export function orderActions(o: ProductionOrder | undefined, h: OrderActionHandlers, router: ReturnType<typeof useRouter>): { primary?: DocAction; menu: DocAction[] } {
  if (!o) return { menu: [] };
  const later = A.notYet;
  const open = isOpen(o);
  const moved = hasMovements(o);
  const builtLater = (key: string, label: string, icon: DocAction["icon"], perm: DocAction["perm"], extra: Partial<DocAction> = {}): DocAction => ({ key, label, icon, perm, disabledReason: later, ...extra });

  if (o.status === "draft")
    return {
      primary: { key: "release", label: A.release, icon: Rocket, perm: "Manufacturing.ProductionOrders.Release", onClick: h.release, disabledReason: h.release ? null : later },
      menu: [
        { key: "edit", label: A.edit, icon: Pencil, perm: "Manufacturing.ProductionOrders.Edit", onClick: () => router.push(`/manufacturing/production-orders/${o.id}/edit`) },
        { key: "cancel", label: A.cancel, icon: Ban, perm: "Manufacturing.ProductionOrders.Cancel", onClick: h.cancel, disabledReason: h.cancel ? null : later },
        { key: "delete", label: A.delete, icon: Trash2, perm: "Manufacturing.ProductionOrders.Delete", destructive: true, separatorBefore: true, onClick: h.remove, disabledReason: h.remove ? null : later },
      ],
    };

  if (open)
    return {
      primary: builtLater("confirm", A.confirm, ClipboardCheck, "Manufacturing.Confirmations.Create"),
      menu: [
        builtLater("receive", A.receive, PackagePlus, "Inventory.ProductionReceipt.Create"),
        builtLater("issue", A.issue, PackageMinus, "Inventory.GoodsIssue.Create", { hidden: !hasManualToIssue(o) }),
        builtLater("return", A.returnExcess, Undo2, "Inventory.ComponentReturn.Create", { separatorBefore: true }),
        builtLater("complete", A.completeFully, CheckCheck, "Manufacturing.ProductionOrders.CompleteFully"),
        o.noReservation
          ? { key: "reserve", label: A.reserve, icon: Lock, perm: "Manufacturing.ProductionOrders.Unreserve", onClick: h.reserve, disabledReason: h.reserve ? null : later }
          : { key: "unreserve", label: A.unreserve, icon: LockOpen, perm: "Manufacturing.ProductionOrders.Unreserve", onClick: h.unreserve, disabledReason: h.unreserve ? null : later },
        { key: "shortage", label: A.shortageSub, icon: GitBranchPlus, perm: "Manufacturing.ProductionOrders.ShortageSubOrder", onClick: h.shortage, disabledReason: h.shortage ? null : later },
        {
          key: "cancel",
          label: A.cancel,
          icon: Ban,
          perm: "Manufacturing.ProductionOrders.Cancel",
          destructive: true,
          separatorBefore: true,
          onClick: h.cancel,
          disabledReason: moved ? A.hasMovements : h.cancel ? null : later,
        },
      ],
    };

  if (o.status === "produced")
    return {
      primary: builtLater("close", A.close, PackageCheck, "Manufacturing.ProductionOrders.Close"),
      menu: [builtLater("return", A.returnExcess, Undo2, "Inventory.ComponentReturn.Create")],
    };
  if (o.status === "closed") return { menu: [builtLater("reopen", A.reopen, ArchiveRestore, "Manufacturing.ProductionOrders.Reopen")] };
  return { menu: [] };
}

export type OrderDialogs = ReactNode;
