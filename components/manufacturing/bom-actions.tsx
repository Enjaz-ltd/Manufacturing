"use client";

import { useRouter } from "next/navigation";
import { Archive, Calculator, CheckCircle2, Copy, GitBranchPlus, Pencil, Star, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ItemSelect } from "@/components/common/entity-selects";
import { FormField } from "@/components/common/form-field";
import { ConfirmDialog, Modal } from "@/components/common/modal";
import type { DocAction } from "@/components/documents/document-layout";
import { Button } from "@/components/ui/button";
import { estimateBomCost } from "@/lib/engine/bom-cost";
import { activationBlockers, canDeleteBom } from "@/lib/engine/boms";
import { formatUnitCost } from "@/lib/format";
import { labels } from "@/lib/i18n/labels";
import { useBomContext } from "@/lib/store/boms";
import { useData } from "@/lib/store/data";
import { useCan } from "@/lib/store/session";
import { bomUsages } from "@/lib/store/usage";
import type { Bom } from "@/lib/types/manufacturing";
import type { Item } from "@/lib/types/reference";

const L = labels.boms;

type Dialog = null | "activate" | "archive" | "delete" | "copy" | "cost";

/** Status-dependent actions of a BOM (spec-boms §3, §8.4) with their dialogs. */
export function useBomActions(bom: Bom | undefined): { primary?: DocAction; menu: DocAction[]; dialogs: ReactNode } {
  const router = useRouter();
  const state = useData();
  const ctx = useBomContext();
  const canEdit = useCan("Manufacturing.Boms.Edit");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [copyProduct, setCopyProduct] = useState<string | null>(null);

  const blockers = useMemo(
    () => (bom && bom.status === "draft" ? activationBlockers(bom, { boms: state.boms, reference: state.reference!, workCenters: state.workCenters, operations: state.operations }) : []),
    [bom, state.boms, state.reference, state.workCenters, state.operations],
  );
  const usageCount = useMemo(() => (bom ? bomUsages(state, bom.id).length : 0), [state, bom]);
  const cost = useMemo(() => {
    if (!bom || !ctx || bom.type === "phantom" || dialog !== "cost") return null;
    try {
      return estimateBomCost(bom, ctx);
    } catch {
      return null;
    }
  }, [bom, ctx, dialog]);

  if (!bom) return { menu: [], dialogs: null };

  const product = state.reference?.items.find((i) => i.id === bom.productItemId);
  const source = bom.sourceBomId ? state.boms.find((b) => b.id === bom.sourceBomId && b.status === "active") : undefined;
  const close = () => setDialog(null);
  const go = (id: string) => router.push(`/manufacturing/boms/${id}`);

  const edit: DocAction = { key: "edit", label: labels.common.edit, icon: Pencil, perm: "Manufacturing.Boms.Edit", onClick: () => router.push(`/manufacturing/boms/${bom.id}/edit`) };
  const newVersion: DocAction = {
    key: "newVersion",
    label: L.newVersion,
    icon: GitBranchPlus,
    perm: "Manufacturing.Boms.Create",
    onClick: () => {
      const id = state.newBomVersion(bom.id);
      toast.success(L.versionCreated);
      router.push(`/manufacturing/boms/${id}/edit`);
    },
  };
  const copy: DocAction = {
    key: "copy",
    label: L.copy,
    icon: Copy,
    perm: "Manufacturing.Boms.Create",
    onClick: () => {
      setCopyProduct(bom.productItemId);
      setDialog("copy");
    },
  };
  const activate: DocAction = {
    key: "activate",
    label: L.activate,
    icon: CheckCircle2,
    perm: "Manufacturing.Boms.Activate",
    disabledReason: blockers[0] ?? null,
    onClick: () => setDialog("activate"),
  };
  const del = canDeleteBom(bom, usageCount);

  let primary: DocAction | undefined;
  const menu: DocAction[] = [];
  if (bom.status === "draft") {
    primary = edit;
    menu.push(activate, copy, { key: "delete", label: labels.common.delete, icon: Trash2, perm: "Manufacturing.Boms.Delete", destructive: true, separatorBefore: true, disabledReason: del.ok ? null : del.reason, onClick: () => setDialog("delete") });
  } else if (bom.status === "active") {
    primary = newVersion;
    menu.push(
      { key: "setDefault", label: L.setDefault, icon: Star, perm: "Manufacturing.Boms.Activate", hidden: bom.isDefault, onClick: () => {
        state.setBomDefault(bom.id);
        toast.success(L.defaultSet);
      } },
      copy,
      { key: "cost", label: L.computeCost, icon: Calculator, hidden: bom.type === "phantom", onClick: () => setDialog("cost") },
      { key: "archive", label: L.archive, icon: Archive, perm: "Manufacturing.Boms.Activate", separatorBefore: true, onClick: () => setDialog("archive") },
    );
  } else {
    primary = copy;
  }

  const productFilter = (i: Item) => (bom.type === "phantom" ? true : i.category === "finished" || i.category === "semi");
  const standard = product?.costMethod === "standard";

  const dialogs = (
    <>
      <ConfirmDialog
        open={dialog === "activate"}
        onOpenChange={(o) => !o && close()}
        title={L.activateTitle}
        description={L.activateBody(source ? `${source.code} v${source.version}` : null)}
        confirmLabel={L.activate}
        onConfirm={() => {
          state.activateBom(bom.id);
          toast.success(L.activated);
        }}
      />
      <ConfirmDialog
        open={dialog === "archive"}
        onOpenChange={(o) => !o && close()}
        title={L.archiveTitle}
        description={L.archiveBody}
        confirmLabel={L.archive}
        onConfirm={() => {
          state.archiveBom(bom.id);
          toast.success(L.archived);
        }}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && close()}
        title={L.deleteTitle}
        description={L.deleteBody}
        confirmLabel={labels.common.delete}
        destructive
        onConfirm={() => {
          state.deleteBom(bom.id);
          toast.success(L.deleted);
          router.push("/manufacturing/boms");
        }}
      />
      <Modal
        open={dialog === "copy"}
        onOpenChange={(o) => !o && close()}
        title={L.copyTitle}
        description={L.copyBody}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              {labels.common.cancel}
            </Button>
            <Button
              disabled={!copyProduct}
              onClick={() => {
                const id = state.copyBom(bom.id, copyProduct!);
                close();
                toast.success(L.copied);
                go(id);
              }}
            >
              {L.copy}
            </Button>
          </>
        }
      >
        <FormField label={L.copyProduct} required>
          <ItemSelect value={copyProduct} onChange={setCopyProduct} filter={productFilter} />
        </FormField>
      </Modal>
      <Modal
        open={dialog === "cost"}
        onOpenChange={(o) => !o && close()}
        title={L.costTitle}
        footer={
          <>
            <Button variant="outline" onClick={close}>
              {labels.common.close}
            </Button>
            {standard && cost && (
              <Button
                disabled={!canEdit}
                title={canEdit ? undefined : labels.common.notAllowed}
                onClick={() => {
                  state.updateStandardCost(bom.id, bom.productItemId, cost.unitCost);
                  close();
                  toast.success(L.standardUpdated);
                }}
              >
                {L.costUpdate}
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <div className="flex items-baseline justify-between rounded-lg bg-surface px-3 py-2">
            <span className="text-muted-foreground">{product?.name}</span>
            <span className="text-lg font-semibold tabular-nums">
              {formatUnitCost(cost?.unitCost)} <span className="text-xs font-normal text-muted-foreground">{labels.app.currency}</span>
            </span>
          </div>
          {product?.standardCost != null && (
            <div className="text-xs text-muted-foreground">
              {L.currentStandardCost}: <span className="tabular-nums">{formatUnitCost(product.standardCost)}</span>
            </div>
          )}
          <p className="text-muted-foreground">{standard ? L.costStandard(formatUnitCost(cost?.unitCost)) : L.costDisplay(L.costMethods[product?.costMethod ?? "average"])}</p>
        </div>
      </Modal>
    </>
  );

  return { primary, menu, dialogs };
}
