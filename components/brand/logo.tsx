import { cn } from "@/lib/utils";

/**
 * ERP wordmark, redrawn as SVG. Uses semantic tokens so it stays legible
 * in both themes (no white card needed).
 */
export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <svg
      viewBox={compact ? "0 0 28 36" : "0 0 132 36"}
      role="img"
      aria-label="ERP"
      className={cn("h-8 w-auto", className)}
      direction="ltr"
    >
      <path d="M4 4h22l-6 7h-9l-2 9h8l-5 6h-4l-2 6H2l6-15H2z" className="fill-brand-accent" />
      {!compact && (
        <text
          x="30"
          y="30"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight={800}
          fontSize={32}
          letterSpacing={-1}
          className="fill-brand dark:fill-foreground"
        >
          ERP
        </text>
      )}
    </svg>
  );
}
