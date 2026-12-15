"use client";

import { Check, ChevronsUpDown, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  /** Secondary line (code, unit, balance …) */
  description?: string;
  /** Extra search keywords */
  keywords?: string[];
  disabled?: boolean;
  /** Shown at the end of the row (e.g. a badge) */
  meta?: ReactNode;
  group?: string;
}

/**
 * Searchable single-select (combobox). Base for every entity picker.
 * Inactive entities are passed as `disabled` so they stay visible but unselectable.
 */
export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = labels.common.selectPlaceholder,
  searchPlaceholder = labels.common.searchPlaceholder,
  disabled,
  invalid,
  clearable,
  id,
  className,
  renderValue,
}: {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  options: SelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  id?: string;
  className?: string;
  renderValue?: (opt: SelectOption) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const groups = useMemo(() => {
    const m = new Map<string, SelectOption[]>();
    for (const o of options) {
      const g = o.group ?? "";
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(o);
    }
    return [...m.entries()];
  }, [options]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        className={cn(
          "flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-start text-sm transition-colors outline-none hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 dark:disabled:bg-input/80 aria-invalid:border-destructive dark:bg-input/30",
          className,
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected ? (renderValue ? renderValue(selected) : selected.label) : placeholder}
        </span>
        {clearable && selected && !disabled ? (
          <span
            role="button"
            tabIndex={-1}
            aria-label={labels.common.remove}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted"
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
          >
            <X className="size-3.5" />
          </span>
        ) : (
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        )}
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) min-w-64 p-0" align="start">
        <Command>
          <CommandInput autoFocus placeholder={searchPlaceholder} />
          <CommandList className="max-h-72">
            <CommandEmpty>{labels.common.noResults}</CommandEmpty>
            {groups.map(([g, opts]) => (
              <CommandGroup key={g || "_"} heading={g || undefined}>
                {opts.map((o) => (
                  <CommandItem
                    key={o.value}
                    value={`${o.label} ${o.description ?? ""} ${(o.keywords ?? []).join(" ")} ${o.value}`}
                    disabled={o.disabled}
                    onSelect={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className="items-start"
                  >
                    <Check className={cn("mt-0.5 size-4", o.value === value ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{o.label}</span>
                      {o.description && <span className="block truncate text-xs text-muted-foreground">{o.description}</span>}
                    </span>
                    {o.meta}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
