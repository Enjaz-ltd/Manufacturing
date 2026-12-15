"use client";

import {
  BookOpenCheck,
  Boxes,
  ClipboardCheck,
  Cog,
  Factory,
  FileBarChart,
  History,
  Layers,
  ListChecks,
  Lock,
  Percent,
  ShieldCheck,
} from "lucide-react";
import { ModuleScreensGrid } from "@/components/common/module-screens-grid";
import { Breadcrumbs } from "@/components/shell/breadcrumbs";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";

const n = labels.nav;
const d = labels.mfgHome.screens;

export default function ManufacturingHome() {
  const activeCenters = useData((s) => s.workCenters.filter((w) => w.isActive).length);
  const activeOperations = useData((s) => s.operations.filter((o) => o.isActive).length);
  const activeBoms = useData((s) => s.boms.filter((b) => b.status === "active").length);
  const activeRates = useData((s) => s.overheadRates.filter((r) => r.isActive).length);
  const openOrders = useData((s) => s.productionOrders.filter((o) => o.status === "released" || o.status === "in_progress").length);
  const ready = useData((s) => s.status === "ready");

  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <Breadcrumbs />
        <h1 className="mt-1 text-xl font-bold">{labels.mfgHome.title}</h1>
        <p className="text-sm text-muted-foreground">{labels.mfgHome.subtitle}</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{labels.mfgHome.masterData}</h2>
        <ModuleScreensGrid
          screens={[
            { href: "/manufacturing/work-centers", title: n.workCenters, description: d.workCenters, icon: Factory, metric: ready ? activeCenters : undefined },
            { href: "/manufacturing/operations", title: n.operations, description: d.operations, icon: ListChecks, metric: ready ? activeOperations : undefined },
            { href: "/manufacturing/boms", title: n.boms, description: d.boms, icon: Layers, metric: ready ? activeBoms : undefined },
            { href: "/manufacturing/overhead-rates", title: n.overheadRates, description: d.overheadRates, icon: Percent, metric: ready ? activeRates : undefined },
          ]}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{labels.mfgHome.execution}</h2>
        <ModuleScreensGrid
          screens={[
            { href: "/manufacturing/production-orders", title: n.productionOrders, description: d.productionOrders, icon: Boxes, tone: "brand", metric: ready ? openOrders : undefined },
            { href: "/manufacturing/work-orders", title: n.workOrders, description: d.workOrders, icon: Cog, tone: "warning" },
            { href: "/manufacturing/confirmations", title: n.confirmations, description: d.confirmations, icon: ClipboardCheck, tone: "success" },
            { href: "/manufacturing/closings", title: n.closings, description: d.closings, icon: Lock, tone: "violet" },
          ]}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{labels.mfgHome.control}</h2>
        <ModuleScreensGrid
          screens={[
            { href: "/manufacturing/reports", title: n.reports, description: d.reports, icon: FileBarChart, tone: "info" },
            { href: "/manufacturing/settings", title: n.mfgSettings, description: d.settings, icon: BookOpenCheck, tone: "neutral" },
            { href: "/manufacturing/permissions", title: n.permissions, description: d.permissions, icon: ShieldCheck, tone: "neutral" },
            { href: "/manufacturing/audit", title: n.audit, description: d.audit, icon: History, tone: "neutral" },
          ]}
        />
      </section>
    </div>
  );
}
