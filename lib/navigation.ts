import {
  Archive,
  Bell,
  CalendarClock,
  Contact,
  Factory,
  FileText,
  FolderKanban,
  GitBranch,
  Inbox,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Receipt,
  ScanBarcode,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Ship,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import { labels } from "@/lib/i18n/labels";

const n = labels.nav;

export interface NavLeaf {
  label: string;
  href: string;
  /** false → route renders the ComingSoon page */
  built?: boolean;
}

export interface NavGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  children?: NavLeaf[];
}

const soon = (label: string, href: string): NavLeaf => ({ label, href, built: false });

export const navigation: NavGroup[] = [
  { key: "dashboard", label: n.dashboard, icon: LayoutDashboard, href: "/dashboard" },
  { key: "inbox", label: n.inbox, icon: Inbox, href: "/inbox" },
  {
    key: "administration",
    label: n.administration,
    icon: Settings,
    children: [soon("المستخدمون", "/administration/users"), soon("المنظمات", "/administration/organizations"), soon("إعدادات النظام", "/administration/settings")],
  },
  {
    key: "shipping",
    label: n.shipping,
    icon: Ship,
    children: [soon("الشحنات", "/shipping/shipments"), soon("تجميع الشحن", "/shipping/consolidation")],
  },
  {
    key: "pos",
    label: n.pos,
    icon: ScanBarcode,
    children: [soon("الجلسات", "/pos/sessions"), soon("العروض", "/pos/promotions")],
  },
  {
    key: "sales",
    label: n.sales,
    icon: Receipt,
    children: [
      soon(n.priceLists, "/sales/price-lists"),
      soon(n.recurring, "/sales/recurring"),
      soon(n.salesInvoice, "/sales/invoices"),
      soon(n.salesReturn, "/sales/returns"),
      soon(n.delivery, "/sales/delivery"),
      soon(n.salesOrder, "/sales/orders"),
      soon(n.salesQuote, "/sales/quotes"),
      soon(n.cashSalesReturn, "/sales/cash-returns"),
      soon(n.cashSalesInvoice, "/sales/cash-invoices"),
      soon(n.preDeliveryReturn, "/sales/pre-delivery-returns"),
      soon(n.salesTemplate, "/sales/templates"),
      soon(n.salesReports, "/sales/reports"),
    ],
  },
  { key: "market", label: n.market, icon: ShoppingCart, children: [soon("المتجر", "/market/store")] },
  {
    key: "inventory",
    label: n.inventory,
    icon: Warehouse,
    children: [
      { label: n.goodsIssues, href: "/inventory/goods-issues" },
      { label: n.goodsReceipts, href: "/inventory/goods-receipts" },
      { label: n.balances, href: "/inventory/balances" },
      { label: n.batches, href: "/inventory/batches" },
      soon(n.items, "/inventory/items"),
      soon(n.warehouses, "/inventory/warehouses"),
      soon(n.transfers, "/inventory/transfers"),
      soon(n.stockCount, "/inventory/stock-count"),
    ],
  },
  {
    key: "hr",
    label: n.hr,
    icon: Users,
    children: [soon(n.employees, "/hr/employees"), soon(n.attendance, "/hr/attendance")],
  },
  { key: "payroll", label: n.payroll, icon: Wallet, children: [soon("مسيرات الرواتب", "/payroll/runs")] },
  {
    key: "finance",
    label: n.finance,
    icon: Landmark,
    children: [soon(n.journalEntries, "/finance/journal-entries"), soon(n.chartOfAccounts, "/finance/accounts"), soon(n.costCenters, "/finance/cost-centers")],
  },
  { key: "security", label: n.security, icon: ShieldCheck, children: [soon("الأدوار", "/security/roles")] },
  {
    key: "purchasing",
    label: n.purchasing,
    icon: ShoppingBag,
    children: [soon(n.purchaseOrders, "/purchasing/orders"), soon(n.purchaseInvoices, "/purchasing/invoices")],
  },
  { key: "archive", label: n.archive, icon: Archive, children: [soon("المستندات المؤرشفة", "/archive/documents")] },
  { key: "forms", label: n.forms, icon: FileText, children: [soon("النماذج", "/forms/list")] },
  { key: "crm", label: n.crm, icon: Contact, children: [soon("العملاء المحتملون", "/crm/leads")] },
  { key: "projects", label: n.projects, icon: FolderKanban, children: [soon("المشاريع", "/projects/list")] },
  {
    key: "manufacturing",
    label: n.manufacturing,
    icon: Factory,
    children: [
      { label: n.mfgDashboard, href: "/manufacturing" },
      { label: n.workCenters, href: "/manufacturing/work-centers" },
      { label: n.operations, href: "/manufacturing/operations" },
      { label: n.boms, href: "/manufacturing/boms" },
      { label: n.overheadRates, href: "/manufacturing/overhead-rates" },
      { label: n.productionOrders, href: "/manufacturing/production-orders" },
      { label: n.workOrders, href: "/manufacturing/work-orders" },
      { label: n.confirmations, href: "/manufacturing/confirmations" },
      { label: n.closings, href: "/manufacturing/closings" },
      { label: n.reports, href: "/manufacturing/reports" },
      { label: n.mfgSettings, href: "/manufacturing/settings" },
      { label: n.permissions, href: "/manufacturing/permissions" },
      { label: n.audit, href: "/manufacturing/audit" },
    ],
  },
  { key: "notifications", label: n.notifications, icon: Bell, children: [soon("كل الإشعارات", "/notifications/all")] },
  { key: "scheduling", label: n.scheduling, icon: CalendarClock, children: [soon("التقويم", "/scheduling/calendar")] },
  { key: "tasks", label: n.tasks, icon: ListChecks, children: [soon("مهامي", "/tasks/mine")] },
  { key: "approvals", label: n.approvals, icon: GitBranch, children: [soon("المسارات", "/approvals/flows")] },
];

/** Best (longest-prefix) nav match for a pathname. */
export function findNav(pathname: string): { group?: NavGroup; leaf?: NavLeaf } {
  let best: { group?: NavGroup; leaf?: NavLeaf; len: number } = { len: -1 };
  for (const g of navigation) {
    if (g.href && (pathname === g.href || pathname.startsWith(g.href + "/")) && g.href.length > best.len) {
      best = { group: g, len: g.href.length };
    }
    for (const c of g.children ?? []) {
      if ((pathname === c.href || pathname.startsWith(c.href + "/")) && c.href.length > best.len) {
        best = { group: g, leaf: c, len: c.href.length };
      }
    }
  }
  return { group: best.group, leaf: best.leaf };
}

/** Default breadcrumb trail for a pathname: group → leaf. */
export function navTrail(pathname: string): { label: string; href?: string }[] {
  const { group, leaf } = findNav(pathname);
  const trail: { label: string; href?: string }[] = [];
  if (group) trail.push({ label: group.label, href: group.href ?? group.children?.[0]?.href });
  if (leaf && leaf.label !== group?.label) trail.push({ label: leaf.label, href: leaf.href });
  return trail;
}

export function isActive(pathname: string, href: string): boolean {
  const { leaf, group } = findNav(pathname);
  return leaf?.href === href || (!leaf && group?.href === href);
}
