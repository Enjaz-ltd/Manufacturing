/** Formatting helpers. Latin digits, YYYY-MM-DD dates, USD amounts. */

const amountFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const unitCostFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const intFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** Money with 2 decimals, e.g. 3,319.00. Negative shown as −1,234.00 */
export function formatAmount(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const v = Math.abs(value) < 0.005 ? 0 : value;
  const s = amountFmt.format(Math.abs(v));
  return v < 0 ? `−${s}` : s;
}

/** Unit cost with 3 decimals, e.g. 3.319 */
export function formatUnitCost(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const s = unitCostFmt.format(Math.abs(value));
  return value < 0 ? `−${s}` : s;
}

/** Quantity: up to `digits` decimals, trailing zeros trimmed. */
export function formatQty(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const f = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });
  const s = f.format(Math.abs(value));
  return value < 0 ? `−${s}` : s;
}

export function formatInt(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return intFmt.format(value);
}

export function formatPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const f = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits });
  return `${f.format(value)}%`;
}

/** Hours, e.g. 1.5 س */
export function formatHours(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatQty(value, 2)} س`;
}

/** Minutes, e.g. 30 د */
export function formatMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatQty(value, 2)} د`;
}

/** YYYY-MM-DD from ISO string or Date */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** YYYY-MM-DD hh:mm AM/PM — as in the screenshot list ("2026-12-15 12:42 PM") */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  let h = d.getHours();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDate(d)} ${h}:${mm} ${ampm}`;
}

/** Round half-up to `digits` decimals (accounting rounding). */
export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round((value + Number.EPSILON) * f) / f;
}
