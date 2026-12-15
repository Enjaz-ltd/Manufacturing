"use client";

/**
 * Entity pickers over reference data. Inactive records stay visible but
 * cannot be picked. Pickers for module entities (work center, operation, BOM,
 * production order) are added with their modules.
 */
import { useMemo } from "react";
import { labels } from "@/lib/i18n/labels";
import { useData, useReference } from "@/lib/store/data";
import type { Item, ItemCategory } from "@/lib/types/reference";
import { SearchableSelect, type SelectOption } from "./searchable-select";

type PickerProps = {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  id?: string;
  placeholder?: string;
  className?: string;
};

const INACTIVE = " (غير نشط)";

export const ITEM_CATEGORY_LABEL: Record<ItemCategory, string> = {
  finished: "منتج نهائي",
  semi: "نصف مصنّع",
  raw: "مادة خام",
  normal: "عادي",
};

export function ItemSelect({ filter, ...p }: PickerProps & { filter?: (i: Item) => boolean }) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(() => {
    if (!ref) return [];
    const uom = Object.fromEntries(ref.uoms.map((u) => [u.id, u.name]));
    return ref.items
      .filter((i) => !i.isService && (filter ? filter(i) : true))
      .map((i) => ({
        value: i.id,
        label: i.name + (i.isActive ? "" : INACTIVE),
        description: `${i.code} · ${ITEM_CATEGORY_LABEL[i.category]} · ${uom[i.baseUomId]}`,
        keywords: [i.code],
        disabled: !i.isActive,
        group: ITEM_CATEGORY_LABEL[i.category],
      }));
  }, [ref, filter]);
  return <SearchableSelect {...p} options={options} />;
}

export function WarehouseSelect(p: PickerProps) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.warehouses ?? []).map((w) => ({
        value: w.id,
        label: `${w.code} — ${w.name}` + (w.isActive ? "" : INACTIVE),
        description: `حساب المخزون ${w.inventoryAccount}`,
        disabled: !w.isActive,
      })),
    [ref],
  );
  return <SearchableSelect {...p} options={options} />;
}

export function EmployeeSelect(p: PickerProps & { allowedIds?: string[] }) {
  const ref = useReference();
  const { allowedIds, ...rest } = p;
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.employees ?? [])
        .filter((e) => !allowedIds?.length || allowedIds.includes(e.id))
        .map((e) => ({
          value: e.id,
          label: e.name + (e.isActive ? "" : INACTIVE),
          description: `${e.code} · ${e.jobTitle}`,
          keywords: [e.code],
          disabled: !e.isActive,
        })),
    [ref, allowedIds],
  );
  return <SearchableSelect {...rest} options={options} />;
}

export function AccountSelect({ types, ...p }: PickerProps & { types?: ("asset" | "expense" | "revenue" | "liability")[] }) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.accounts ?? [])
        .filter((a) => !types || types.includes(a.type))
        .map((a) => ({
          value: a.number,
          label: `${a.number} — ${a.name}` + (a.isActive ? "" : INACTIVE),
          keywords: [a.number],
          disabled: !a.isActive,
        })),
    [ref, types],
  );
  return <SearchableSelect {...p} options={options} />;
}

export function CostCenterSelect(p: PickerProps) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.costCenters ?? []).map((c) => ({
        value: c.id,
        label: c.name + (c.isActive ? "" : INACTIVE),
        description: c.code,
        keywords: [c.code],
        disabled: !c.isActive,
      })),
    [ref],
  );
  return <SearchableSelect {...p} options={options} />;
}

export function FixedAssetSelect(p: PickerProps) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.fixedAssets ?? []).map((f) => ({
        value: f.id,
        label: f.name + (f.isActive ? "" : INACTIVE),
        description: f.code,
        keywords: [f.code],
        disabled: !f.isActive,
      })),
    [ref],
  );
  return <SearchableSelect {...p} options={options} />;
}

export function QualityFormSelect(p: PickerProps) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(
    () =>
      (ref?.qualityForms ?? []).map((q) => ({
        value: q.id,
        label: q.name + (q.isActive ? "" : INACTIVE),
        description: `${q.code} · ${q.fields.length} حقول`,
        disabled: !q.isActive,
      })),
    [ref],
  );
  return <SearchableSelect {...p} options={options} />;
}

/** Units allowed for one item (its base unit + alternatives). */
export function UomSelect({ itemId, ...p }: PickerProps & { itemId?: string | null }) {
  const ref = useReference();
  const options = useMemo<SelectOption[]>(() => {
    if (!ref) return [];
    const item = ref.items.find((i) => i.id === itemId);
    const ids = item ? item.uoms.map((u) => u.uomId) : ref.uoms.map((u) => u.id);
    return ids.map((id) => {
      const u = ref.uoms.find((x) => x.id === id)!;
      const f = item?.uoms.find((x) => x.uomId === id)?.factor;
      return { value: u.id, label: u.name, description: f && f !== 1 ? `= ${f} ${ref.uoms.find((x) => x.id === item!.baseUomId)?.name}` : undefined };
    });
  }, [ref, itemId]);
  return <SearchableSelect {...p} options={options} />;
}

/**
 * Work center picker (WC-11): inactive centers are listed but cannot be picked
 * for new records; a record that already holds one keeps showing it.
 */
export function WorkCenterSelect(p: PickerProps) {
  const centers = useData((s) => s.workCenters);
  const options = useMemo<SelectOption[]>(
    () =>
      centers.map((w) => ({
        value: w.id,
        label: w.name + (w.isActive ? "" : INACTIVE),
        description: `${w.code} · ${labels.workCenters.types[w.type]}`,
        keywords: [w.code],
        disabled: !w.isActive && w.id !== p.value,
      })),
    [centers, p.value],
  );
  return <SearchableSelect {...p} options={options} />;
}

/** Operation template picker (OP-8): inactive templates cannot be added to new BOMs. */
export function OperationSelect(p: PickerProps) {
  const operations = useData((s) => s.operations);
  const options = useMemo<SelectOption[]>(
    () =>
      operations.map((o) => ({
        value: o.id,
        label: o.name + (o.isActive ? "" : INACTIVE),
        description: o.code,
        keywords: [o.code],
        disabled: !o.isActive && o.id !== p.value,
      })),
    [operations, p.value],
  );
  return <SearchableSelect {...p} options={options} />;
}
