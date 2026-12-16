"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/modal";
import type { DocAction } from "@/components/documents/document-layout";
import { issueCorrectionBlocker, receiptCorrectionBlocker, StockError } from "@/lib/engine/stock-docs";
import { labels } from "@/lib/i18n/labels";
import type { Permission } from "@/lib/permissions";
import { useData } from "@/lib/store/data";
import { useStockContext, useStockWorld } from "@/lib/store/stock";
import type { GoodsIssue, GoodsReceipt } from "@/lib/types/inventory";
import { announce } from "./announce";

const L = labels.inventory;

type Target = { type: "issue"; doc: GoodsIssue } | { type: "receipt"; doc: GoodsReceipt } | null;

const RECEIPT_PERM: Record<GoodsReceipt["kind"], Permission> = {
  production_receipt: "Inventory.ProductionReceipt.Correct",
  component_return: "Inventory.ComponentReturn.Correct",
  other_receipt: "Inventory.OtherReceipt.Create",
};

/** CR-1 / CR-2: "تصحيح" on a posted document, with the engine's blocker as the disabled reason. */
export function useStockDocActions(t: Target): { menu: DocAction[]; dialogs: ReactNode } {
  const router = useRouter();
  const world = useStockWorld();
  const ctx = useStockContext();
  const correctIssue = useData((s) => s.correctGoodsIssue);
  const correctReceipt = useData((s) => s.correctGoodsReceipt);
  const [open, setOpen] = useState(false);
  if (!t || !ctx) return { menu: [], dialogs: null };

  const blocker = t.type === "issue" ? issueCorrectionBlocker(world, t.doc.id) : receiptCorrectionBlocker(world, ctx, t.doc.id);
  const perm: Permission = t.type === "issue" ? "Inventory.GoodsIssue.Correct" : RECEIPT_PERM[t.doc.kind];

  const run = () => {
    try {
      const res = t.type === "issue" ? correctIssue(t.doc.id) : correctReceipt(t.doc.id);
      announce(res, "correct");
      router.push(t.type === "issue" ? `/inventory/goods-issues/${res.id}` : `/inventory/goods-receipts/${res.id}`);
    } catch (e) {
      if (e instanceof StockError) toast.error(L.cannotCorrect, { description: e.errors.join("\n") });
      else throw e;
    }
  };

  return {
    menu: [{ key: "correct", label: L.correct, icon: Undo2, perm, destructive: true, onClick: () => setOpen(true), disabledReason: blocker }],
    dialogs: (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={L.correctTitle(t.doc.number)}
        description={t.type === "receipt" && t.doc.kind === "production_receipt" ? L.correctBodyReceipt : L.correctBody}
        confirmLabel={L.correct}
        destructive
        onConfirm={() => {
          setOpen(false);
          run();
        }}
      />
    ),
  };
}
