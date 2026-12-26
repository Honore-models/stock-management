import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Boxes, PackageX, Receipt, TrendingUp, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { addDays, daysBetween, resolveRange } from "@/lib/dates";
import { formatDate, money, num, percent, qty } from "@/lib/format";
import { getSummary, totals } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DeptBadge, PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import { TrendChart, CHART, type TrendPoint } from "@/components/trend-chart";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { DailySession, Product } from "@/lib/types";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage(props: PageProps<"/dashboard">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const range = resolveRange(sp);
  // Trend: the selected range, or the last 14 days when the range is a single day
  const trendFrom = range.from === range.to ? addDays(range.to, -13) : range.from;

  const supabase = await createClient();
  const [rows, trendRows, products, openSessions, recent, discrepancies, outstanding] = await Promise.all([
    getSummary(range.from, range.to),
    getSummary(trendFrom, range.to),
    supabase.from("products").select("*").eq("active", true),
    supabase.from("session_items").select("opening_qty, added_qty, returned_qty, removed_qty, recorded_sales_qty, unit_cost, session:daily_sessions!inner(status)").neq("session.status", "closed"),
    supabase
      .from("daily_sessions")
      .select("*, employee:profiles!daily_sessions_employee_id_fkey(full_name)")
      .order("business_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("stock_discrepancies").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase
      .from("daily_sessions")
      .select("id, expected_cash, expected_momo, payment_status, payments(kind, status, confirmed_amount)")
      .neq("status", "open")
      .in("payment_status", ["pending", "submitted", "partially_paid", "discrepancy"]),
  ]);

  const t = totals(rows);
  const productList = (products.data ?? []) as Product[];
  const storeValue = productList.reduce((a, p) => a + num(p.stock_qty) * num(p.avg_cost), 0);
  const heldValue = (openSessions.data ?? []).reduce(
    (a, i) =>
      a + (num(i.opening_qty) + num(i.added_qty) - num(i.returned_qty) - num(i.removed_qty) - num(i.recorded_sales_qty)) * num(i.unit_cost),
    0,
  );
  const lowStock = productList.filter((p) => num(p.stock_qty) <= num(p.low_stock_threshold));
  const outstandingAmount = (outstanding.data ?? []).reduce((a, s) => {
    const paid = (s.payments ?? [])
      .filter((p: { kind: string; status: string }) => p.kind !== "direct_to_owner" && p.status === "confirmed")
      .reduce((x: number, p: { confirmed_amount: number | null }) => x + num(p.confirmed_amount), 0);
    return a + Math.max(0, num(s.expected_cash) + num(s.expected_momo) - paid);
  }, 0);
  const paymentIssues = (outstanding.data ?? []).filter((s) => s.payment_status === "discrepancy").length;

  const trend: TrendPoint[] = daysBetween(trendFrom, range.to).map((d) => {
    const day = trendRows.filter((r) => r.business_date === d);
    const dt = totals(day);
    return {
      date: d,
      label: new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      bar: Math.round(dt.bar.revenue),
      butchery: Math.round(dt.butchery.revenue),
      profit: Math.round(dt.combined.profit),
    };
  });

  const recentSessions = (recent.data ?? []) as (DailySession & { employee: { full_name: string } | null })[];
  const incomplete = t.combined.unclosed > 0;

  return (
    <>
      <PageHeader title="Business overview" description={`Performance · ${range.label}`} />
      <div className="mb-6">
        <RangeFilter basePath="/dashboard" current={range.key} from={range.from} to={range.to} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total revenue" value={money(t.combined.revenue)} icon={<TrendingUp />} sub={`${t.combined.sessions} session(s)`} />
        <StatCard
          label="Profit after recorded costs"
          value={money(t.combined.profit)}
          tone={t.combined.profit >= 0 ? "positive" : "negative"}
          sub={incomplete ? `${t.combined.unclosed} session(s) not yet closed` : "All sessions closed"}
        />
        <StatCard label="Bar revenue" value={money(t.bar.revenue)} tone="bar" sub={`${qty(t.bar.qty)} units sold`} />
        <StatCard label="Butchery revenue" value={money(t.butchery.revenue)} tone="butchery" sub={`${qty(t.butchery.qty, "kg", true)} sold`} />
        <StatCard label="Expenses" value={money(t.combined.expenses)} icon={<Receipt />} sub={`incl. ${money(t.shared.expenses)} shared`} />
        <StatCard label="Stock value" value={money(storeValue + heldValue)} icon={<Boxes />} sub={`${money(heldValue)} with employees`} />
        <StatCard
          label="Outstanding payments"
          value={money(outstandingAmount)}
          tone={outstandingAmount > 0 ? "warning" : "default"}
          icon={<Wallet />}
          sub={paymentIssues ? `${paymentIssues} with a discrepancy` : "Awaiting confirmation"}
        />
        <StatCard
          label="Open stock discrepancies"
          value={discrepancies.count ?? 0}
          tone={(discrepancies.count ?? 0) > 0 ? "negative" : "default"}
          icon={<AlertTriangle />}
          sub="Need owner review"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Sales and profit trend</CardTitle>
            <CardDescription>Daily revenue by department, with profit after recorded costs</CardDescription>
          </CardHeader>
          <CardContent>
            <TrendChart data={trend} />
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-primary-700">View as table</summary>
              <Table className="mt-2">
                <THead><TR><TH>Date</TH><TH className="text-right">Bar</TH><TH className="text-right">Butchery</TH><TH className="text-right">Profit</TH></TR></THead>
                <TBody>
                  {trend.map((p) => (
                    <TR key={p.date}>
                      <TD>{formatDate(p.date)}</TD>
                      <TD className="tabular text-right">{money(p.bar, false)}</TD>
                      <TD className="tabular text-right">{money(p.butchery, false)}</TD>
                      <TD className="tabular text-right">{money(p.profit, false)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </details>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Department revenue</CardTitle>
            <CardDescription>{range.label}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {[
              { name: "Bar", v: t.bar, color: CHART.bar },
              { name: "Butchery", v: t.butchery, color: CHART.butchery },
            ].map((d) => (
              <div key={d.name}>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="flex items-center gap-2 font-medium">
                    <span className="size-2.5 rounded-full" style={{ background: d.color }} /> {d.name}
                  </span>
                  <span className="tabular text-muted">
                    {money(d.v.revenue)} · {percent(d.v.revenue, t.combined.revenue)}
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: percent(d.v.revenue, t.combined.revenue), background: d.color }} />
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-xs">
                  <div><dt className="text-muted">Gross</dt><dd className="tabular font-semibold">{money(d.v.gross, false)}</dd></div>
                  <div><dt className="text-muted">Losses</dt><dd className="tabular font-semibold">{money(d.v.losses, false)}</dd></div>
                  <div><dt className="text-muted">Profit</dt><dd className={`tabular font-semibold ${d.v.profit < 0 ? "text-red-600" : "text-emerald-700"}`}>{money(d.v.profit, false)}</dd></div>
                </dl>
              </div>
            ))}
            {t.shared.expenses > 0 ? (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted">
                Shared expenses of {money(t.shared.expenses)} are deducted once in the combined profit.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent daily sessions</CardTitle>
            <Link href="/sessions" className="text-sm font-medium text-primary-700 hover:underline">All sessions</Link>
          </CardHeader>
          <CardContent className="px-0 sm:px-0">
            <Table>
              <THead>
                <TR><TH>Date</TH><TH>Employee</TH><TH>Dept</TH><TH className="text-right">Revenue</TH><TH>Stock</TH><TH>Payment</TH></TR>
              </THead>
              <TBody>
                {recentSessions.length === 0 ? (
                  <TR><TD colSpan={6} className="py-6 text-center text-muted">No sessions yet.</TD></TR>
                ) : null}
                {recentSessions.map((s) => (
                  <TR key={s.id}>
                    <TD><Link href={`/sessions/${s.id}`} className="font-medium text-primary-700 hover:underline">{formatDate(s.business_date)}</Link></TD>
                    <TD>{s.employee?.full_name}</TD>
                    <TD><DeptBadge departmentId={s.department_id} /></TD>
                    <TD className="tabular text-right">{s.status === "open" ? "—" : money(s.revenue, false)}</TD>
                    <TD><SessionStatusBadge status={s.status} /></TD>
                    <TD><PaymentStatusBadge status={s.payment_status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2"><PackageX className="size-4 text-red-500" /> Low stock</CardTitle>
            <Link href="/inventory" className="text-sm font-medium text-primary-700 hover:underline">Inventory</Link>
          </CardHeader>
          <CardContent>
            {lowStock.length === 0 ? (
              <p className="text-sm text-muted">All products are above their low-stock level.</p>
            ) : (
              <ul className="divide-y divide-border">
                {lowStock.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="flex items-center gap-2"><DeptBadge departmentId={p.department_id} /> {p.name}</span>
                    <span className="tabular font-semibold text-red-600">{qty(p.stock_qty, p.unit, p.department_id === 2)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
