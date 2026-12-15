import type { RoleId } from "@/lib/i18n/labels";

/**
 * Permission catalogue (names after plan §3.1 `Manufacturing.*` + the Inventory
 * permissions used by production). Role assignments follow docs/spec-*.md §5
 * (derived from the walkthrough's "who did what" — see WORKLOG assumptions).
 */
export const PERMISSIONS = {
  // Work centers (§1)
  "Manufacturing.WorkCenters.View": "عرض مراكز العمل",
  "Manufacturing.WorkCenters.Create": "إنشاء مركز عمل",
  "Manufacturing.WorkCenters.Edit": "تعديل مركز عمل",
  "Manufacturing.WorkCenters.EditRates": "تعديل أسعار مركز العمل",
  "Manufacturing.WorkCenters.Delete": "حذف مركز عمل",
  "Manufacturing.WorkCenters.Activate": "تنشيط / إلغاء تنشيط مركز عمل",
  // Operations (§2)
  "Manufacturing.Operations.View": "عرض العمليات",
  "Manufacturing.Operations.Create": "إنشاء عملية",
  "Manufacturing.Operations.Edit": "تعديل عملية",
  "Manufacturing.Operations.Delete": "حذف عملية",
  "Manufacturing.Operations.Activate": "تنشيط / إلغاء تنشيط عملية",
  // BOMs (§3)
  "Manufacturing.Boms.View": "عرض قوائم المواد",
  "Manufacturing.Boms.Create": "إنشاء قائمة مواد",
  "Manufacturing.Boms.Edit": "تعديل قائمة مواد (مسودة)",
  "Manufacturing.Boms.Delete": "حذف قائمة مواد",
  "Manufacturing.Boms.Activate": "تفعيل / أرشفة قائمة مواد",
  // Overhead rates (§4)
  "Manufacturing.OverheadRates.View": "عرض نسب التحميل",
  "Manufacturing.OverheadRates.Create": "إنشاء نسبة تحميل",
  "Manufacturing.OverheadRates.Edit": "تعديل نسبة تحميل",
  "Manufacturing.OverheadRates.Delete": "حذف نسبة تحميل",
  "Manufacturing.OverheadRates.Activate": "تنشيط / إلغاء تنشيط نسبة تحميل",
  // Settings (§5)
  "Manufacturing.Settings.View": "عرض إعدادات التصنيع",
  "Manufacturing.Settings.Edit": "تعديل إعدادات التصنيع",
  // Production orders (§6, §9)
  "Manufacturing.ProductionOrders.View": "عرض أوامر الإنتاج",
  "Manufacturing.ProductionOrders.Create": "إنشاء أمر إنتاج",
  "Manufacturing.ProductionOrders.Edit": "تعديل أمر إنتاج",
  "Manufacturing.ProductionOrders.Delete": "حذف أمر إنتاج",
  "Manufacturing.ProductionOrders.Release": "إطلاق أمر إنتاج",
  "Manufacturing.ProductionOrders.Cancel": "إلغاء أمر إنتاج",
  "Manufacturing.ProductionOrders.Unreserve": "إلغاء الحجز وإعادته",
  "Manufacturing.ProductionOrders.ShortageSubOrder": "أمر فرعي للنقص",
  "Manufacturing.ProductionOrders.CompleteFully": "إنجاز الأمر بالكامل",
  "Manufacturing.ProductionOrders.Close": "إغلاق أمر الإنتاج",
  "Manufacturing.ProductionOrders.Reopen": "إعادة فتح أمر الإنتاج",
  // Confirmations (§8)
  "Manufacturing.Confirmations.View": "عرض التأكيدات وأوامر العمل",
  "Manufacturing.Confirmations.Create": "إنشاء تأكيد عملية",
  "Manufacturing.Confirmations.Correct": "تصحيح تأكيد عملية",
  // Reports (§13)
  "Manufacturing.Reports.CostAnalysis": "تقرير تحليل تكلفة الأمر",
  "Manufacturing.Reports.Wip": "تقرير رصيد WIP ومطابقته",
  "Manufacturing.Reports.Variances": "تقرير تحليل الانحرافات",
  "Manufacturing.Reports.WorkCenterPerformance": "تقرير أداء مراكز العمل",
  "Manufacturing.Reports.ProductCost": "تقرير تكلفة الإنتاج حسب المنتج",
  "Manufacturing.Reports.MaterialConsumption": "تقرير استهلاك المواد",
  "Manufacturing.Reports.BatchGenealogy": "تقرير تتبع الدفعة",
  // Permissions screen
  "Manufacturing.Permissions.Manage": "إدارة الصلاحيات",
  // Inventory (§7)
  "Inventory.Documents.View": "عرض المستندات المخزنية والأرصدة",
  "Inventory.GoodsIssue.Create": "إخراج مخزني بأساس أمر إنتاج",
  "Inventory.GoodsIssue.Correct": "تصحيح إخراج مخزني",
  "Inventory.ComponentReturn.Create": "إرجاع مكوّنات",
  "Inventory.ComponentReturn.Correct": "تصحيح إرجاع مكوّنات",
  "Inventory.ProductionReceipt.Create": "استلام إنتاج",
  "Inventory.ProductionReceipt.Correct": "تصحيح استلام إنتاج",
  "Inventory.OtherReceipt.Create": "إدخال مخزني (شراء / تحويل وارد)",
} as const;

export type Permission = keyof typeof PERMISSIONS;

export const PERMISSION_GROUPS: { label: string; prefix: string }[] = [
  { label: "مراكز العمل", prefix: "Manufacturing.WorkCenters." },
  { label: "العمليات", prefix: "Manufacturing.Operations." },
  { label: "قوائم المواد", prefix: "Manufacturing.Boms." },
  { label: "نسب التحميل", prefix: "Manufacturing.OverheadRates." },
  { label: "الإعدادات", prefix: "Manufacturing.Settings." },
  { label: "أوامر الإنتاج", prefix: "Manufacturing.ProductionOrders." },
  { label: "التأكيدات", prefix: "Manufacturing.Confirmations." },
  { label: "التقارير", prefix: "Manufacturing.Reports." },
  { label: "الصلاحيات", prefix: "Manufacturing.Permissions." },
  { label: "المخزون", prefix: "Inventory." },
];

const ALL = Object.keys(PERMISSIONS) as Permission[];
const views = ALL.filter((p) => p.endsWith(".View") && p !== "Manufacturing.Settings.View");
const pick = (...ps: Permission[]) => ps;

export const ROLE_DEFAULTS: Record<RoleId, Permission[]> = {
  super_admin: ALL,
  production_engineer: [
    ...views,
    "Manufacturing.Settings.View",
    "Manufacturing.WorkCenters.Create",
    "Manufacturing.WorkCenters.Edit",
    "Manufacturing.WorkCenters.EditRates",
    "Manufacturing.WorkCenters.Delete",
    "Manufacturing.WorkCenters.Activate",
    "Manufacturing.Operations.Create",
    "Manufacturing.Operations.Edit",
    "Manufacturing.Operations.Delete",
    "Manufacturing.Operations.Activate",
    "Manufacturing.Boms.Create",
    "Manufacturing.Boms.Edit",
    "Manufacturing.Boms.Delete",
    "Manufacturing.Boms.Activate",
    "Manufacturing.Reports.WorkCenterPerformance",
    "Manufacturing.Reports.MaterialConsumption",
    "Manufacturing.Reports.BatchGenealogy",
  ],
  accountant: [
    ...views,
    "Manufacturing.WorkCenters.EditRates",
    "Manufacturing.OverheadRates.Create",
    "Manufacturing.OverheadRates.Edit",
    "Manufacturing.OverheadRates.Delete",
    "Manufacturing.OverheadRates.Activate",
    "Manufacturing.Settings.View",
    "Manufacturing.Settings.Edit",
    "Manufacturing.ProductionOrders.Close",
    "Manufacturing.ProductionOrders.Reopen",
    "Manufacturing.Reports.CostAnalysis",
    "Manufacturing.Reports.Wip",
    "Manufacturing.Reports.Variances",
    "Manufacturing.Reports.WorkCenterPerformance",
    "Manufacturing.Reports.ProductCost",
    "Manufacturing.Reports.MaterialConsumption",
    "Manufacturing.Reports.BatchGenealogy",
  ],
  production_planner: [
    ...views,
    "Manufacturing.ProductionOrders.Create",
    "Manufacturing.ProductionOrders.Edit",
    "Manufacturing.ProductionOrders.Delete",
    "Manufacturing.ProductionOrders.Release",
    "Manufacturing.ProductionOrders.Cancel",
    "Manufacturing.ProductionOrders.Unreserve",
    "Manufacturing.ProductionOrders.ShortageSubOrder",
    "Manufacturing.ProductionOrders.CompleteFully",
    "Manufacturing.Reports.CostAnalysis",
    "Manufacturing.Reports.Wip",
    "Manufacturing.Reports.Variances",
    "Manufacturing.Reports.WorkCenterPerformance",
    "Manufacturing.Reports.ProductCost",
    "Manufacturing.Reports.MaterialConsumption",
    "Manufacturing.Reports.BatchGenealogy",
  ],
  work_center_supervisor: [
    ...views,
    ...pick("Manufacturing.Confirmations.Create", "Manufacturing.Confirmations.Correct", "Manufacturing.Reports.WorkCenterPerformance"),
  ],
  materials_storekeeper: [
    ...views,
    ...pick(
      "Inventory.GoodsIssue.Create",
      "Inventory.GoodsIssue.Correct",
      "Inventory.ComponentReturn.Create",
      "Inventory.ComponentReturn.Correct",
      "Inventory.OtherReceipt.Create",
      "Manufacturing.Reports.MaterialConsumption",
      "Manufacturing.Reports.BatchGenealogy",
    ),
  ],
  production_storekeeper: [
    ...views,
    ...pick(
      "Inventory.ProductionReceipt.Create",
      "Inventory.ProductionReceipt.Correct",
      "Manufacturing.Reports.MaterialConsumption",
      "Manufacturing.Reports.BatchGenealogy",
    ),
  ],
};

export type PermissionOverrides = Partial<Record<RoleId, Partial<Record<Permission, boolean>>>>;

export function roleHas(role: RoleId, perm: Permission, overrides?: PermissionOverrides): boolean {
  const o = overrides?.[role]?.[perm];
  if (o !== undefined) return o;
  return ROLE_DEFAULTS[role].includes(perm);
}
