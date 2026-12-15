"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";
import { SearchableSelect, type SelectOption } from "./searchable-select";

/**
 * Multi-item editor shown as chips. With `options`, items are picked from a
 * searchable list (e.g. allowed employees); without, free text is typed.
 */
export function ChipListEditor({
  value,
  onChange,
  options,
  placeholder,
  emptyText,
  disabled,
  className,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  options?: SelectOption[];
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const labelOf = (v: string) => options?.find((o) => o.value === v)?.label ?? v;
  const add = (v: string | null) => {
    const t = v?.trim();
    if (!t || value.includes(t)) return;
    onChange([...value, t]);
    setText("");
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent p-1.5">
        {value.length === 0 && <span className="px-1 text-xs text-muted-foreground">{emptyText ?? labels.common.none}</span>}
        {value.map((v) => (
          <span key={v} className="inline-flex h-6 items-center gap-1 rounded-full bg-secondary ps-2.5 pe-1 text-xs">
            {labelOf(v)}
            {!disabled && (
              <button
                type="button"
                aria-label={labels.common.remove}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() => onChange(value.filter((x) => x !== v))}
              >
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
      </div>
      {!disabled &&
        (options ? (
          <SearchableSelect
            value={null}
            onChange={add}
            options={options.map((o) => ({ ...o, disabled: o.disabled || value.includes(o.value) }))}
            placeholder={placeholder ?? labels.common.add}
          />
        ) : (
          <div className="flex gap-1.5">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add(text);
                }
              }}
              placeholder={placeholder}
              className="h-8 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring"
            />
            <button
              type="button"
              onClick={() => add(text)}
              className="inline-flex size-8 items-center justify-center rounded-lg border hover:bg-accent"
              aria-label={labels.common.add}
            >
              <Plus className="size-4" />
            </button>
          </div>
        ))}
    </div>
  );
}
