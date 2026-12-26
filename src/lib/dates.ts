import { TIMEZONE } from "./format";

/** Today's date in Kigali as YYYY-MM-DD */
export function kigaliToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type RangeKey = "today" | "yesterday" | "week" | "month" | "custom";

export const RANGE_LABELS: Record<RangeKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This week",
  month: "This month",
  custom: "Custom",
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Resolves ?range=&from=&to= search params into a concrete date range. Weeks start on Monday. */
export function resolveRange(params: { range?: string; from?: string; to?: string }): {
  key: RangeKey; from: string; to: string; label: string;
} {
  const today = kigaliToday();
  const key = (params.range as RangeKey) || "today";
  switch (key) {
    case "yesterday": {
      const y = addDays(today, -1);
      return { key, from: y, to: y, label: "Yesterday" };
    }
    case "week": {
      const dow = new Date(today + "T12:00:00Z").getUTCDay();
      const from = addDays(today, -((dow + 6) % 7));
      return { key, from, to: today, label: "This week" };
    }
    case "month":
      return { key, from: today.slice(0, 8) + "01", to: today, label: "This month" };
    case "custom": {
      let from = params.from && ISO.test(params.from) ? params.from : today;
      let to = params.to && ISO.test(params.to) ? params.to : from;
      if (from > to) [from, to] = [to, from];
      return { key, from, to, label: from === to ? from : `${from} → ${to}` };
    }
    default:
      return { key: "today", from: today, to: today, label: "Today" };
  }
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let d = from;
  while (d <= to && out.length < 400) {
    out.push(d);
    d = addDays(d, 1);
  }
  return out;
}
