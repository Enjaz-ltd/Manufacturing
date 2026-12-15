"use client";

import { Check, ChevronDown, X } from "lucide-react";
import { useState } from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { labels } from "@/lib/i18n/labels";
import { cn } from "@/lib/utils";

export interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

/**
 * The unified list filter: a compact chip-style dropdown with multi-select.
 * Empty selection = no filter.
 */
export function FilterSelect({
  label,
  options,
  value,
  onChange,
  searchable = options.length > 7,
  className,
}: {
  label: string;
  options: FilterOption[];
  value: string[];
  onChange: (value: string[]) => void;
  searchable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const active = value.length > 0;
  const summary =
    value.length === 0 ? null : value.length === 1 ? options.find((o) => o.value === value[0])?.label : `${value.length} ${labels.common.selected}`;

  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors hover:bg-accent",
          active ? "border-primary/40 bg-accent font-medium text-foreground" : "border-dashed text-muted-foreground",
          className,
        )}
      >
        <span>{label}</span>
        {summary && (
          <>
            <span className="h-3.5 w-px bg-border" />
            <span className="max-w-32 truncate">{summary}</span>
          </>
        )}
        {active ? (
          <span
            role="button"
            tabIndex={-1}
            aria-label={labels.common.clearFilters}
            className="-me-1 rounded p-0.5 hover:bg-muted"
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
          >
            <X className="size-3" />
          </span>
        ) : (
          <ChevronDown className="size-3" />
        )}
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <Command>
          {searchable && <CommandInput autoFocus placeholder={labels.common.searchPlaceholder} />}
          <CommandList className="max-h-64">
            <CommandEmpty>{labels.common.noResults}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => {
                const on = value.includes(o.value);
                return (
                  <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => toggle(o.value)}>
                    <span
                      className={cn(
                        "flex size-4 items-center justify-center rounded border",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-input",
                      )}
                    >
                      {on && <Check className="size-3" />}
                    </span>
                    <span className="flex-1 truncate">{o.label}</span>
                    {o.count !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{o.count}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {active && (
            <div className="border-t p-1">
              <button
                type="button"
                className="w-full rounded-md px-2 py-1.5 text-center text-xs text-muted-foreground hover:bg-accent"
                onClick={() => onChange([])}
              >
                {labels.common.clearFilters}
              </button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
