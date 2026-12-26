export const TIMEZONE = "Africa/Kigali";

const rwf = new Intl.NumberFormat("en-RW", { maximumFractionDigits: 0 });
const qtyFmt = new Intl.NumberFormat("en-RW", { maximumFractionDigits: 3 });
const kgFmt = new Intl.NumberFormat("en-RW", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

export function num(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** 43000 -> "43,000 RWF" */
export function money(v: unknown, withCurrency = true): string {
  const n = Math.round(num(v));
  const s = rwf.format(Math.abs(n));
  return `${n < 0 ? "−" : ""}${s}${withCurrency ? " RWF" : ""}`;
}

/** Signed money for differences: +1,000 / −1,000 */
export function signedMoney(v: unknown): string {
  const n = Math.round(num(v));
  if (n === 0) return money(0);
  return `${n > 0 ? "+" : "−"}${rwf.format(Math.abs(n))} RWF`;
}

/** Quantity with its unit. Bar uses whole units, butchery uses kg with decimals. */
export function qty(v: unknown, unit?: string | null, isWeight = false): string {
  const n = num(v);
  const s = isWeight ? kgFmt.format(n) : qtyFmt.format(n);
  if (!unit) return s;
  return `${s} ${isWeight ? "kg" : unit}`;
}

export function isWeightDept(departmentId: number | null | undefined) {
  return departmentId === 2;
}

export function formatDate(d: string | Date | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + "T12:00:00Z") : new Date(d);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: TIMEZONE }).format(date);
}

export function formatDateTime(d: string | Date | null | undefined): string {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TIMEZONE,
  }).format(new Date(d));
}

export function percent(part: number, total: number): string {
  if (!total) return "0%";
  return `${((part / total) * 100).toFixed(1)}%`;
}
