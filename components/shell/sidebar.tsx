"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronLeft, PanelRightClose, PanelRightOpen } from "lucide-react";
import { useEffect } from "react";
import { Logo } from "@/components/brand/logo";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { findNav, isActive, navigation, type NavGroup } from "@/lib/navigation";
import { labels } from "@/lib/i18n/labels";
import { useUi } from "@/lib/store/ui";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const pathname = usePathname();
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggle = useUi((s) => s.toggleSidebar);
  const openGroups = useUi((s) => s.openGroups);
  const setGroupOpen = useUi((s) => s.setGroupOpen);
  const activeGroup = findNav(pathname).group?.key;

  // Auto-open the group that contains the current page.
  useEffect(() => {
    if (activeGroup && !openGroups[activeGroup]) setGroupOpen(activeGroup, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup]);

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-screen shrink-0 flex-col border-e bg-sidebar text-sidebar-foreground transition-[width] duration-200",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <div className={cn("flex h-14 items-center gap-2 px-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <Link href="/manufacturing" className="ps-2" aria-label={labels.app.name}>
            <Logo className="h-8" />
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? labels.common.expandSidebar : labels.common.collapseSidebar}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent"
        >
          {collapsed ? <PanelRightOpen className="size-4" /> : <PanelRightClose className="size-4" />}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-6 [scrollbar-width:thin]">
        <ul className="space-y-0.5">
          {navigation.map((g) => (
            <SidebarGroup
              key={g.key}
              group={g}
              pathname={pathname}
              collapsed={collapsed}
              open={!!openGroups[g.key]}
              isActiveGroup={activeGroup === g.key}
              onToggle={(o) => setGroupOpen(g.key, o)}
            />
          ))}
        </ul>
      </nav>
    </aside>
  );
}

function SidebarGroup({
  group,
  pathname,
  collapsed,
  open,
  isActiveGroup,
  onToggle,
}: {
  group: NavGroup;
  pathname: string;
  collapsed: boolean;
  open: boolean;
  isActiveGroup: boolean;
  onToggle: (open: boolean) => void;
}) {
  const Icon = group.icon;
  const hasChildren = !!group.children?.length;
  const headerClass = cn(
    "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors",
    isActiveGroup && hasChildren
      ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-sm"
      : isActiveGroup
        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
        : "hover:bg-sidebar-accent",
    collapsed && "justify-center px-0",
  );

  const content = (
    <>
      <Icon className="size-4 shrink-0" />
      {!collapsed && <span className="flex-1 truncate text-start">{group.label}</span>}
      {!collapsed && hasChildren && (
        open ? <ChevronDown className="size-3.5 opacity-70" /> : <ChevronLeft className="size-3.5 opacity-70" />
      )}
    </>
  );

  const header =
    hasChildren && !collapsed ? (
      <button type="button" className={headerClass} onClick={() => onToggle(!open)} aria-expanded={open}>
        {content}
      </button>
    ) : (
      <Link href={group.href ?? group.children?.[0]?.href ?? "#"} className={headerClass}>
        {content}
      </Link>
    );

  return (
    <li>
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger render={<div />}>{header}</TooltipTrigger>
          <TooltipContent side="left">{group.label}</TooltipContent>
        </Tooltip>
      ) : (
        header
      )}
      {hasChildren && open && !collapsed && (
        <ul className="mt-0.5 mb-1 space-y-0.5 pe-1 ps-7">
          {group.children!.map((c) => {
            const active = isActive(pathname, c.href);
            return (
              <li key={c.href}>
                <Link
                  href={c.href}
                  className={cn(
                    "flex h-8 items-center rounded-md px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active && "bg-sidebar-accent font-semibold text-sidebar-accent-foreground",
                  )}
                >
                  <span className="truncate">{c.label}</span>
                  {c.built === false && <span className="ms-auto text-[10px] text-muted-foreground/70">{labels.common.comingSoon}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
