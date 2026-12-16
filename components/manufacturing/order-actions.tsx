"use client";

import { ArchiveRestore, Ban, CheckCheck, ClipboardCheck, GitBranchPlus, Lock, LockOpen, PackageCheck, PackageMinus, PackagePlus, Pencil, Rocket, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import type { DocAction } from "@/components/documents/document-layout";
import { hasManualToIssue, hasMovements } from "@/lib/engine/orders";
import { isOpen } from "@/lib/engine/reservation";
import { labels } from "@/lib/i18n/labels";
import type { ProductionOrder } from "@/lib/types/manufacturing";

const A = labels.productionOrders.actions;

export interface OrderActionHandlers {
  release?: () => void;
  cancel?: () => void;
  remove?: () => void;
  unreserve?: () => void;
  reserve?: () => void;
  shortage?: () => void;
  complete?: () => void;
  close?: () => void;
  reopen?: () => void;
  /** Why reopen is not possible now (RO-1), if any */
  reopenBlocker?: string | null;
}

/**
 * Buttons by status and role (spec §3, §5). Execution actions of later modules are shown disabled.
 */
export function orderActions(o: ProductionOrder | undefined, h: OrderActionHandlers, router: ReturnType<typeof useRouter>): { primary?: DocAction; menu: DocAction[] } {
  if (!o) return { menu: [] };
  const later = A.notYet;
  const open = isOpen(o);
  const moved = hasMovements(o);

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
      primary: {
        key: "confirm",
        label: A.confirm,
        icon: ClipboardCheck,
        perm: "Manufacturing.Confirmations.Create",
        onClick: () => router.push(`/manufacturing/confirmations/new?order=${o.id}`),
        disabledReason: o.workOrders.some((w) => w.status === "ready" || w.status === "in_progress") ? null : labels.confirmations.noOpenWorkOrders,
      },
      menu: [
        { key: "receive", label: A.receive, icon: PackagePlus, perm: "Inventory.ProductionReceipt.Create", onClick: () => router.push(`/inventory/goods-receipts/new?kind=production&order=${o.id}`) },
        { key: "issue", label: A.issue, icon: PackageMinus, perm: "Inventory.GoodsIssue.Create", hidden: !hasManualToIssue(o), onClick: () => router.push(`/inventory/goods-issues/new?order=${o.id}`) },
        { key: "return", label: A.returnExcess, icon: Undo2, perm: "Inventory.ComponentReturn.Create", separatorBefore: true, onClick: () => router.push(`/inventory/goods-receipts/new?kind=return&order=${o.id}`) },
        { key: "complete", label: A.completeFully, icon: CheckCheck, perm: "Manufacturing.ProductionOrders.CompleteFully", onClick: h.complete, disabledReason: h.complete ? null : later },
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
      primary: { key: "close", label: A.close, icon: PackageCheck, perm: "Manufacturing.ProductionOrders.Close", onClick: h.close, disabledReason: h.close ? null : later },
      menu: [{ key: "return", label: A.returnExcess, icon: Undo2, perm: "Inventory.ComponentReturn.Create", onClick: () => router.push(`/inventory/goods-receipts/new?kind=return&order=${o.id}`) }],
    };
  if (o.status === "closed")
    return { menu: [{ key: "reopen", label: A.reopen, icon: ArchiveRestore, perm: "Manufacturing.ProductionOrders.Reopen", destructive: true, onClick: h.reopen, disabledReason: h.reopen ? (h.reopenBlocker ?? null) : later }] };
  return { menu: [] };
}

export type OrderDialogs = ReactNode;
