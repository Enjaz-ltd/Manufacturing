"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ListPage } from "@/components/data-table/list-page";
import type { Column, ListFilter } from "@/components/data-table/types";
import { formatDateTime } from "@/lib/format";
import { labels, type RoleId } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import type { AuditEntry } from "@/lib/types/common";

const A = labels.auditScreen;

/** Unified audit trail of the manufacturing module (screen 4 of the five-screen pattern). */
export default function AuditLog() {
  const status = useData((s) => s.status);
  const audit = useData((s) => s.audit);
  const centers = useData((s) => s.workCenters);
  const operations = useData((s) => s.operations);
  const boms = useData((s) => s.boms);
  const rates = useData((s) => s.overheadRates);
  const orders = useData((s) => s.productionOrders);
  const issues = useData((s) => s.goodsIssues);
  const receipts = useData((s) => s.goodsReceipts);
  const confirmations = useData((s) => s.confirmations);
  const load = useData((s) => s.load);

  const recordOf = useMemo(() => {
    const wc = new Map(centers.map((w) => [w.id, w]));
    const op = new Map(operations.map((o) => [o.id, o]));
    const bm = new Map(boms.map((b) => [b.id, b]));
    const oh = new Map(rates.map((r) => [r.id, r]));
    const po = new Map(orders.map((o) => [o.id, o]));
    // Deleted records keep their "code — name" in the delete entry.
    const deleted = new Map(audit.filter((e) => e.action === "delete" && e.details).map((e) => [`${e.entity}:${e.entityId}`, e.details!]));
    return (e: AuditEntry): { label: string; href?: string } => {
      if (e.entity === "workCenter") {
        const w = wc.get(e.entityId);
        return w ? { label: `${w.code} — ${w.name}`, href: `/manufacturing/work-centers/${w.id}` } : { label: `${deleted.get(`workCenter:${e.entityId}`) ?? e.entityId} ${A.deletedRecord}` };
      }
      if (e.entity === "operation") {
        const o = op.get(e.entityId);
        return o ? { label: `${o.code} — ${o.name}`, href: `/manufacturing/operations/${o.id}` } : { label: `${deleted.get(`operation:${e.entityId}`) ?? e.entityId} ${A.deletedRecord}` };
      }
      if (e.entity === "bom") {
        const b = bm.get(e.entityId);
        return b ? { label: `${b.code} v${b.version} — ${b.name}`, href: `/manufacturing/boms/${b.id}` } : { label: `${deleted.get(`bom:${e.entityId}`) ?? e.entityId} ${A.deletedRecord}` };
      }
      if (e.entity === "overheadRate") {
        const r = oh.get(e.entityId);
        return r ? { label: `${r.code} — ${r.name}`, href: `/manufacturing/overhead-rates/${r.id}` } : { label: `${deleted.get(`overheadRate:${e.entityId}`) ?? e.entityId} ${A.deletedRecord}` };
      }
      if (e.entity === "productionOrder") {
        const o = po.get(e.entityId);
        return o ? { label: o.number, href: `/manufacturing/production-orders/${o.id}` } : { label: `${deleted.get(`productionOrder:${e.entityId}`) ?? e.entityId} ${A.deletedRecord}` };
      }
      if (e.entity === "goodsIssue") {
        const g = issues.find((x) => x.id === e.entityId);
        return g ? { label: g.number, href: `/inventory/goods-issues/${g.id}` } : { label: e.details ?? e.entityId };
      }
      if (e.entity === "goodsReceipt") {
        const r = receipts.find((x) => x.id === e.entityId);
        return r ? { label: r.number, href: `/inventory/goods-receipts/${r.id}` } : { label: e.details ?? e.entityId };
      }
      if (e.entity === "confirmation") {
        const c = confirmations.find((x) => x.id === e.entityId);
        return c ? { label: c.number, href: `/manufacturing/confirmations/${c.id}` } : { label: e.details ?? e.entityId };
      }
      if (e.entity === "settings") return { label: labels.mfgSettings.title, href: "/manufacturing/settings" };
      if (e.entity === "permission") return { label: e.entityId === "all" ? labels.common.all : labels.roles[e.entityId as RoleId] ?? e.entityId };
      return { label: e.entityId };
    };
  }, [centers, operations, boms, rates, orders, issues, receipts, confirmations, audit]);

  const columns: Column<AuditEntry>[] = [
    { id: "at", header: A.at, fixed: true, value: (r) => r.at, cell: (r) => <span className="tabular-nums">{formatDateTime(r.at)}</span> },
    { id: "entity", header: A.entity, value: (r) => r.entity, groupable: true, groupLabel: (v) => A.entities[v] ?? v, cell: (r) => A.entities[r.entity] ?? r.entity },
    {
      id: "record",
      header: A.record,
      value: (r) => recordOf(r).label,
      cell: (r) => {
        const rec = recordOf(r);
        return rec.href ? (
          <Link href={rec.href} className="text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
            {rec.label}
          </Link>
        ) : (
          <span className="text-muted-foreground">{rec.label}</span>
        );
      },
    },
    { id: "action", header: A.action, value: (r) => r.label, cell: (r) => <span className="font-medium">{r.label}</span> },
    { id: "user", header: A.user, value: (r) => r.userName, groupable: true },
    { id: "role", header: A.role, value: (r) => labels.roles[r.role], groupable: true },
    {
      id: "changes",
      header: A.changes,
      sortable: false,
      className: "max-w-96 whitespace-normal text-xs text-muted-foreground",
      cell: (r) =>
        r.changes?.length
          ? r.changes.map((c) => `${c.field}: ${c.from ?? "—"} ← ${c.to ?? "—"}`).join(" · ")
          : r.action === "delete"
            ? ""
            : (r.details ?? ""),
    },
  ];

  const filters: ListFilter<AuditEntry>[] = [
    {
      id: "entity",
      label: A.entity,
      options: (rows) => [...new Set(rows.map((r) => r.entity))].map((v) => ({ value: v, label: A.entities[v] ?? v })),
      match: (r, v) => v.includes(r.entity),
    },
    {
      id: "role",
      label: A.role,
      options: (Object.keys(labels.roles) as RoleId[]).map((r) => ({ value: r, label: labels.roles[r] })),
      match: (r, v) => v.includes(r.role),
    },
    {
      id: "user",
      label: A.user,
      options: (rows) => [...new Set(rows.map((r) => r.userName))].map((v) => ({ value: v, label: v })),
      match: (r, v) => v.includes(r.userName),
    },
  ];

  return (
    <ListPage
      rows={status === "ready" ? audit : undefined}
      loading={status === "loading" || status === "idle"}
      error={status === "error"}
      onRetry={load}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => recordOf(r).href}
      filters={filters}
      search={(r) => `${recordOf(r).label} ${r.label} ${r.userName} ${r.details ?? ""}`}
      searchPlaceholder={A.searchPlaceholder}
      defaultSort={{ id: "at", dir: "desc" }}
      selectable={false}
    />
  );
}
