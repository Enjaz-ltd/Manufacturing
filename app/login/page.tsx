"use client";

import { useRouter } from "next/navigation";
import { Check, LogIn } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserAvatar } from "@/components/shell/user-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { labels, type RoleId } from "@/lib/i18n/labels";
import { MOCK_USERS, ROLE_IDS, useSession } from "@/lib/store/session";
import { cn } from "@/lib/utils";

const ROLE_HINTS: Record<RoleId, string> = {
  super_admin: "كل الصلاحيات",
  production_engineer: "مراكز العمل، العمليات، قوائم المواد وتفعيلها",
  accountant: "نسب التحميل، الإعدادات، إغلاق الأوامر",
  production_planner: "إنشاء الأوامر وإطلاقها، الحجز، الأوامر الفرعية",
  work_center_supervisor: "تأكيد العمليات ونموذج الجودة",
  materials_storekeeper: "صرف المواد وإرجاعها",
  production_storekeeper: "استلام الإنتاج",
};

export default function LoginPage() {
  const router = useRouter();
  const signIn = useSession((s) => s.signIn);
  const [role, setRole] = useState<RoleId>("super_admin");

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-surface p-4">
      <div className="absolute end-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-xl rounded-2xl border bg-card p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <Logo className="h-10" />
          <h1 className="mt-2 text-xl font-bold">{labels.login.title}</h1>
          <p className="text-sm text-muted-foreground">{labels.login.subtitle}</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            signIn(role);
            router.push("/manufacturing");
          }}
          className="space-y-5"
        >
          <div className="space-y-1.5">
            <Label htmlFor="username">{labels.login.username}</Label>
            <Input id="username" value={MOCK_USERS[role].username} readOnly dir="ltr" className="text-start" />
          </div>

          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium">{labels.login.role}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ROLE_IDS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  aria-pressed={role === r}
                  className={cn(
                    "flex items-start gap-2.5 rounded-lg border p-2.5 text-start transition-colors hover:bg-accent",
                    role === r && "border-primary bg-accent ring-1 ring-primary",
                  )}
                >
                  <UserAvatar name={MOCK_USERS[r].name} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{labels.roles[r]}</span>
                    <span className="block truncate text-xs text-muted-foreground">{ROLE_HINTS[r]}</span>
                  </span>
                  {role === r && <Check className="size-4 text-primary" />}
                </button>
              ))}
            </div>
          </fieldset>

          <Button type="submit" className="w-full" size="lg">
            <LogIn />
            {labels.login.submit}
          </Button>
          <p className="text-center text-xs text-muted-foreground">{labels.login.hint}</p>
        </form>
      </div>
    </main>
  );
}
