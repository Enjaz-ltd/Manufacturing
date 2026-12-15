/** The mock's "today". All seed data is relative to this date. */
export const TODAY = "2026-12-15";
export const CURRENT_YEAR = 2026;

/** Timestamp on the mock "today" with the real time of day (local, no TZ suffix). */
export function nowIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${TODAY}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
