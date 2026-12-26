import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Activity log" };

const TABLES: Record<string, string> = {
  daily_sessions: "Session", session_items: "Session stock", payments: "Payment", stock_adjustments: "Adjustment",
  stock_discrepancies: "Discrepancy", products: "Product", inventory_batches: "Purchase", expenses: "Expense",
  credit_sales: "Credit sale", credit_repayments: "Credit repayment", profiles: "Account", business_settings: "Settings",
  correction_requests: "Correction request",
};

const IGNORE = new Set(["updated_at", "created_at"]);

function diff(oldData: Record<string, unknown> | null, newData: Record<string, unknown> | null) {
  if (!oldData || !newData) return [];
  return Object.keys(newData)
    .filter((k) => !IGNORE.has(k) && JSON.stringify(oldData[k]) !== JSON.stringify(newData[k]))
    .map((k) => ({ key: k, from: oldData[k], to: newData[k] }));
}

const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default async function ActivityPage(props: PageProps<"/activity">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const page = Math.max(0, Number(sp.page ?? 0) || 0);
  const table = sp.table && TABLES[sp.table] ? sp.table : undefined;
  const corrections = sp.only === "corrections";
  const supabase = await createClient();
  let q = supabase
    .from("audit_logs")
    .select("*, actor:profiles(full_name)")
    .order("created_at", { ascending: false })
    .range(page * 50, page * 50 + 49);
  if (table) q = q.eq("table_name", table);
  if (corrections) q = q.not("reason", "is", null);
  const { data } = await q;

  const link = (params: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    Object.entries({ table, only: sp.only, ...params }).forEach(([k, v]) => v && p.set(k, v));
    return `/activity?${p}`;
  };

  return (
    <>
      <PageHeader title="Activity log" description="Every change, approval and correction — with the previous value, new value, reason, time and user." />
      <div className="mb-4 flex flex-wrap gap-1">
        <Link href={link({ table: undefined })} className={cn("rounded-md px-3 py-1.5 text-sm ring-1 ring-border bg-white", !table && "bg-primary-700 text-white ring-primary-700")}>All</Link>
        {Object.entries(TABLES).map(([k, v]) => (
          <Link key={k} href={link({ table: k })} className={cn("rounded-md px-3 py-1.5 text-sm ring-1 ring-border bg-white", table === k && "bg-primary-700 text-white ring-primary-700")}>{v}</Link>
        ))}
        <Link href={link({ only: corrections ? undefined : "corrections" })} className={cn("rounded-md px-3 py-1.5 text-sm ring-1 ring-amber-300 bg-amber-50 text-amber-800", corrections && "bg-amber-600 text-white")}>With a reason</Link>
      </div>
      <Card>
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {(data ?? []).length === 0 ? <p className="p-6 text-center text-sm text-muted">No activity.</p> : null}
          {(data ?? []).map((row) => {
            const changes = diff(row.old_data, row.new_data);
            return (
              <div key={row.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={row.action === "delete" ? "danger" : row.action === "insert" ? "success" : "default"}>{row.action}</Badge>
                  <span className="font-medium">{TABLES[row.table_name] ?? row.table_name}</span>
                  <span className="text-muted">by {row.actor?.full_name ?? "system"} · {formatDateTime(row.created_at)}</span>
                  {row.new_data?.session_id || row.table_name === "daily_sessions" ? (
                    <Link className="text-xs text-primary-700 hover:underline" href={`/sessions/${row.table_name === "daily_sessions" ? row.record_id : row.new_data?.session_id ?? row.old_data?.session_id}`}>open session</Link>
                  ) : null}
                </div>
                {row.reason ? <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-800">Reason: {row.reason}</p> : null}
                {changes.length ? (
                  <ul className="mt-1 grid gap-0.5 text-xs">
                    {changes.slice(0, 12).map((c) => (
                      <li key={c.key} className="tabular">
                        <span className="text-muted">{c.key}:</span> <span className="text-red-600 line-through">{show(c.from)}</span> → <span className="text-emerald-700">{show(c.to)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </CardContent>
      </Card>
      <div className="mt-4 flex justify-between text-sm">
        {page > 0 ? <Link href={link({ page: String(page - 1) })} className="text-primary-700 hover:underline">← Newer</Link> : <span />}
        {(data ?? []).length === 50 ? <Link href={link({ page: String(page + 1) })} className="text-primary-700 hover:underline">Older →</Link> : null}
      </div>
    </>
  );
}
