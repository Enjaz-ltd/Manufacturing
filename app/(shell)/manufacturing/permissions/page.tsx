"use client";

import { Check, RotateCcw, ShieldCheck } from "lucide-react";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/modal";
import { Breadcrumbs } from "@/components/shell/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { labels, type RoleId } from "@/lib/i18n/labels";
import { PERMISSION_GROUPS, PERMISSIONS, ROLE_DEFAULTS, roleHas, type Permission } from "@/lib/permissions";
import { useData } from "@/lib/store/data";
import { ROLE_IDS, useCan, useSession } from "@/lib/store/session";
import { cn } from "@/lib/utils";

const P = labels.permissionsScreen;
const ALL = Object.keys(PERMISSIONS) as Permission[];

export default function PermissionsMatrix() {
  const overrides = useSession((s) => s.overrides);
  const setOverride = useSession((s) => s.setOverride);
  const resetOverrides = useSession((s) => s.resetOverrides);
  const logAudit = useData((s) => s.logAudit);
  const canManage = useCan("Manufacturing.Permissions.Manage");
  const [confirm, setConfirm] = useState(false);

  const customized = (role: RoleId, perm: Permission) => {
    const o = overrides[role]?.[perm];
    return o !== undefined && o !== ROLE_DEFAULTS[role].includes(perm);
  };
  const count = ROLE_IDS.reduce((n, r) => n + ALL.filter((p) => customized(r, p)).length, 0);

  const toggle = (role: RoleId, perm: Permission) => {
    const next = !roleHas(role, perm, overrides);
    setOverride(role, perm, next);
    logAudit({
      entity: "permission",
      entityId: role,
      action: "edit",
      label: P.changed,
      details: `${labels.roles[role]} · ${PERMISSIONS[perm]}: ${next ? P.granted : P.revoked}`,
    });
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Breadcrumbs />
          <h1 className="mt-1 flex items-center gap-2 text-xl font-bold">
            <ShieldCheck className="size-5 text-muted-foreground" />
            {P.title}
          </h1>
          <p className="max-w-2xl text-xs text-muted-foreground">{P.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {count > 0 && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">{P.overridesCount(count)}</span>}
          <button
            type="button"
            disabled={!canManage || count === 0}
            onClick={() => setConfirm(true)}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <RotateCcw />
            {P.restoreDefaults}
          </button>
        </div>
      </div>

      {!canManage && <div className="rounded-xl border border-info/30 bg-info-soft px-4 py-2.5 text-sm text-info">{P.readOnly}</div>}

      <div className="overflow-auto rounded-xl border bg-card">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-table-head text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="min-w-64 px-3 py-2.5 text-start font-medium">{P.permission}</th>
              {ROLE_IDS.map((r) => (
                <th key={r} className="px-2 py-2.5 text-center font-medium whitespace-nowrap">
                  {labels.roles[r]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_GROUPS.map((g) => {
              const perms = ALL.filter((p) => p.startsWith(g.prefix));
              return (
                <Fragment key={g.prefix}>
                  <tr className="border-b bg-muted/60">
                    <td colSpan={ROLE_IDS.length + 1} className="px-3 py-1.5 text-xs font-semibold">
                      {g.label}
                    </td>
                  </tr>
                  {perms.map((perm) => (
                    <tr key={perm} className="border-b last:border-0 hover:bg-accent/30">
                      <td className="px-3 py-1.5">
                        <div>{PERMISSIONS[perm]}</div>
                        <div className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                          {perm}
                        </div>
                      </td>
                      {ROLE_IDS.map((role) => {
                        const on = roleHas(role, perm, overrides);
                        const locked = role === "super_admin" || !canManage;
                        const cell = (
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={on}
                            aria-label={`${labels.roles[role]} · ${PERMISSIONS[perm]}`}
                            disabled={locked}
                            onClick={() => toggle(role, perm)}
                            className={cn(
                              "relative inline-flex size-5 items-center justify-center rounded border transition-colors",
                              on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background",
                              locked ? "cursor-not-allowed opacity-60" : "hover:border-primary",
                            )}
                          >
                            {on && <Check className="size-3.5" />}
                            {customized(role, perm) && <span className="absolute -end-1 -top-1 size-2 rounded-full bg-warning ring-2 ring-card" title={P.customized} />}
                          </button>
                        );
                        return (
                          <td key={role} className="px-2 py-1.5 text-center">
                            {role === "super_admin" ? (
                              <Tooltip>
                                <TooltipTrigger render={<span className="inline-flex" />}>{cell}</TooltipTrigger>
                                <TooltipContent>{P.superAdminLocked}</TooltipContent>
                              </Tooltip>
                            ) : (
                              cell
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={P.restoreTitle}
        description={P.restoreBody}
        confirmLabel={P.restoreDefaults}
        onConfirm={() => {
          resetOverrides();
          logAudit({ entity: "permission", entityId: "all", action: "reset", label: P.restored });
          toast.success(P.restored);
        }}
      />
    </div>
  );
}
