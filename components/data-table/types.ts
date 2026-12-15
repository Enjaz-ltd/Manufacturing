import type { ReactNode } from "react";
import type { FilterOption } from "@/components/common/filter-select";
import type { Tone } from "@/lib/types/common";

export interface Column<T> {
  id: string;
  header: string;
  /** Cell renderer. Defaults to the raw `value`. */
  cell?: (row: T) => ReactNode;
  /** Plain value for sorting, searching, grouping. */
  value?: (row: T) => string | number | null | undefined;
  align?: "start" | "end" | "center";
  sortable?: boolean;
  /** Numeric value summed in the total row */
  sum?: (row: T) => number;
  sumFormat?: (total: number) => ReactNode;
  /** Hidden by default (user can show it from "الأعمدة") */
  hidden?: boolean;
  /** Offered in "تجميع حسب" */
  groupable?: boolean;
  /** Label for a group value (defaults to String(value)) */
  groupLabel?: (value: string) => string;
  className?: string;
  headerClassName?: string;
  /** Always visible; not listed in column chooser */
  fixed?: boolean;
}

export interface StatusTab<T> {
  key: string;
  label: string;
  filter?: (row: T) => boolean;
  /** Tone of the count chip when inactive (e.g. danger for "متأخرة") */
  tone?: Tone;
}

export interface ListFilter<T> {
  id: string;
  label: string;
  /** Static options or derived from the current rows */
  options: FilterOption[] | ((rows: T[]) => FilterOption[]);
  match: (row: T, values: string[]) => boolean;
}

export interface SortState {
  id: string;
  dir: "asc" | "desc";
}
