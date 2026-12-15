"use client";

import { forwardRef, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Label + control + hint/error, as in the screenshot header grid (asterisk for required). */
export function FormField({
  label,
  htmlFor,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  required?: boolean;
  error?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label !== null && (
        <Label htmlFor={htmlFor} className="text-xs font-medium text-foreground/80">
          {label}
          {required && <span className="text-danger">*</span>}
        </Label>
      )}
      {children}
      {error ? (
        <p className="text-[11px] text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** Responsive grid for document header fields (4 columns on desktop, like the screenshot). */
export function FieldGrid({ children, cols = 4, className }: { children: ReactNode; cols?: 2 | 3 | 4 | 5; className?: string }) {
  const c = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-2 xl:grid-cols-4", 5: "md:grid-cols-3 xl:grid-cols-5" }[cols];
  return <div className={cn("grid grid-cols-1 gap-x-4 gap-y-3", c, className)}>{children}</div>;
}

/** Read-only value display used in detail screens. */
export function ReadField({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="min-h-8 rounded-md border border-transparent bg-muted/50 px-2.5 py-1.5 text-sm">{children ?? "—"}</div>
    </div>
  );
}

/**
 * Numeric input that keeps a free-typed string while editing and reports a number.
 * `decimals` limits precision; LTR digits.
 */
export const NumberInput = forwardRef<
  HTMLInputElement,
  {
    value: number | null | undefined;
    onChange: (value: number | null) => void;
    decimals?: number;
    min?: number;
    suffix?: ReactNode;
    disabled?: boolean;
    readOnly?: boolean;
    invalid?: boolean;
    id?: string;
    className?: string;
    placeholder?: string;
  }
>(function NumberInput({ value, onChange, decimals = 3, min, suffix, disabled, readOnly, invalid, id, className, placeholder }, ref) {
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value));
  const [prevValue, setPrevValue] = useState(value);
  // Sync from outside changes (adjust-state-during-render pattern).
  if (prevValue !== value) {
    setPrevValue(value);
    const parsed = text === "" ? null : Number(text);
    if (parsed !== value) setText(value === null || value === undefined ? "" : String(value));
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        ref={ref}
        id={id}
        inputMode="decimal"
        dir="ltr"
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        className={cn("text-end tabular-nums", suffix && "pe-10", readOnly && "bg-muted/50")}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d.\-]/g, "");
          setText(t);
          if (t === "" || t === "-") return onChange(null);
          const n = Number(t);
          if (!Number.isNaN(n)) onChange(decimals >= 0 ? Number(n.toFixed(decimals)) : n);
        }}
        onBlur={() => {
          if (min !== undefined && value !== null && value !== undefined && value < min) onChange(min);
        }}
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 start-2.5 flex items-center text-xs text-muted-foreground">
          {suffix}
        </span>
      )}
    </div>
  );
});

export function DateInput({
  value,
  onChange,
  disabled,
  id,
  invalid,
  className,
}: {
  value: string | null | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
  invalid?: boolean;
  className?: string;
}) {
  return (
    <Input
      id={id}
      type="date"
      dir="ltr"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      className={cn("text-end tabular-nums", className)}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
