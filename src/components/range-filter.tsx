import Link from "next/link";
import { cn } from "@/lib/utils";
import { RANGE_LABELS, type RangeKey } from "@/lib/dates";

/** Date range selector driven by search params (works without JavaScript). */
export function RangeFilter({
  basePath,
  current,
  from,
  to,
  extra = {},
}: {
  basePath: string;
  current: RangeKey;
  from: string;
  to: string;
  extra?: Record<string, string | undefined>;
}) {
  const keys: RangeKey[] = ["today", "yesterday", "week", "month"];
  const qs = (range: string) => {
    const p = new URLSearchParams();
    p.set("range", range);
    Object.entries(extra).forEach(([k, v]) => v && p.set(k, v));
    return `${basePath}?${p.toString()}`;
  };
  return (
    <div className="no-print flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
        {keys.map((k) => (
          <Link
            key={k}
            href={qs(k)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100",
              current === k && "bg-primary-700 text-white hover:bg-primary-700",
            )}
          >
            {RANGE_LABELS[k]}
          </Link>
        ))}
      </div>
      <form action={basePath} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="range" value="custom" />
        {Object.entries(extra).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <input
          type="date"
          name="from"
          defaultValue={from}
          className="h-9 rounded-md border border-border bg-white px-2 text-sm"
          aria-label="From"
        />
        <span className="text-muted">→</span>
        <input
          type="date"
          name="to"
          defaultValue={to}
          className="h-9 rounded-md border border-border bg-white px-2 text-sm"
          aria-label="To"
        />
        <button
          className={cn(
            "h-9 rounded-md px-3 text-sm font-medium ring-1 ring-border bg-white hover:bg-slate-50",
            current === "custom" && "bg-primary-700 text-white ring-primary-700 hover:bg-primary-800",
          )}
        >
          Apply
        </button>
      </form>
    </div>
  );
}
