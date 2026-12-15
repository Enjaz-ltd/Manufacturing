import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { labels } from "@/lib/i18n/labels";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface">
      <Logo className="h-10" />
      <p className="text-muted-foreground">{labels.login.subtitle}</p>
      <ThemeToggle />
    </main>
  );
}
