"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/modal";
import { labels } from "@/lib/i18n/labels";
import { useData } from "@/lib/store/data";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { UserMenu } from "./user-menu";

function ShellUserMenu() {
  const [confirm, setConfirm] = useState(false);
  const reset = useData((s) => s.reset);
  return (
    <>
      <UserMenu onResetData={() => setConfirm(true)} />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={labels.common.resetData}
        description={labels.common.resetDataConfirm}
        destructive
        onConfirm={async () => {
          await reset();
          toast.success(labels.common.resetDataDone);
        }}
      />
    </>
  );
}

export function AppShell({ children, userArea, notifications }: { children: ReactNode; userArea?: ReactNode; notifications?: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar userArea={userArea ?? <ShellUserMenu />} notifications={notifications} />
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
