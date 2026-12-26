import Link from "next/link";
import { Plus, ShoppingCart } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveRange } from "@/lib/dates";
import { formatDate, money, num, qty } from "@/lib/format";
import { getSummary, totals } from "@/lib/queries";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { StatCard } from "@/components/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import type { DailySession, Product } from "@/lib/types";

export async function DepartmentPage({ dept, searchParams }: { dept: 1 | 2; searchParams: Record<string, string | undefined> }) {
  const w = dept === 2;
  const code = w ? "butchery" : "bar";
  const range = resolveRange(searchParams);
  const supabase = await createClient();
  const [rows, { data: products }, { data: sessions }, { data: employees }] = await Promise.all([
    getSummary(range.from, range.to),
    supabase.from("products").select("*").eq("department_id", dept).eq("active", true).order("name"),
    supabase
      .from("daily_sessions")
      .select("*, employee:profiles!daily_sessions_employee_id_fkey(full_name)")
      .eq("department_id", dept)
      .or(`status.neq.closed,and(business_date.gte.${range.from},business_date.lte.${range.to})`)
      .order("business_date", { ascending: false })
      .limit(50),
    supabase.from("profiles").select("id, full_name, active").eq("department_id", dept).eq("role", "employee").order("full_name"),
  ]);
  const t = totals(rows)[code];
  const list = (products ?? []) as Product[];
  const ss = (sessions ?? []) as (DailySession & { employee: { full_name: string } | null })[];
  const stockValue = list.reduce((a, p) => a + num(p.stock_qty) * num(p.avg_cost), 0);

  return (
    <>
      <PageHeader
        accent={code}
        title={w ? "Butchery" : "Bar"}
        description={w ? "Meat stock in kilograms, sales by weight, waste and trimming." : "Drinks stock in units, daily sales and employee handovers."}
        actions={
          <>
            <Link href={`/sessions/new?dept=${code}`} className={buttonVariants({ variant: code })}><Plus /> Open session</Link>
            <Link href="/inventory" className={buttonVariants({ variant: "outline" })}><ShoppingCart /> Record purchase</Link>
          </>
        }
      />
      <div className="mb-6"><RangeFilter basePath={`/${code}`} current={range.key} from={range.from} to={range.to} /></div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Revenue" value={money(t.revenue)} tone={code} sub={w ? `${qty(t.qty, "kg", true)} sold` : `${qty(t.qty)} units sold`} />
        <StatCard label="Gross profit" value={money(t.gross)} sub={`COGS ${money(t.cogs)}`} />
        <StatCard label="Losses & expenses" value={money(t.losses + t.expenses)} tone={t.losses + t.expenses > 0 ? "warning" : "default"} sub={`Losses ${money(t.losses)}`} />
        <StatCard label="Profit after recorded costs" value={money(t.profit)} tone={t.profit >= 0 ? "positive" : "negative"} sub={`Store stock value ${money(stockValue)}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>Sessions</CardTitle></CardHeader>
          <CardContent className="px-0 sm:px-0">
            <Table>
              <THead><TR><TH>Date</TH><TH>Employee</TH><TH className="text-right">Revenue</TH><TH>Stock</TH><TH>Payment</TH></TR></THead>
              <TBody>
                {ss.length === 0 ? <TR><TD colSpan={5} className="py-6 text-center text-muted">No sessions in this period.</TD></TR> : null}
                {ss.map((s) => (
                  <TR key={s.id}>
                    <TD><Link className="font-medium text-primary-700 hover:underline" href={`/sessions/${s.id}`}>{formatDate(s.business_date)}</Link></TD>
                    <TD>{s.employee?.full_name}</TD>
                    <TD className="tabular text-right">{s.status === "open" ? "—" : money(s.revenue, false)}</TD>
                    <TD><SessionStatusBadge status={s.status} /></TD>
                    <TD><PaymentStatusBadge status={s.payment_status} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Store stock</CardTitle></CardHeader>
            <CardContent>
              <ul className="divide-y divide-border text-sm">
                {list.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2">
                    <span>{p.name} <span className="text-xs text-muted">{money(p.selling_price, false)}/{w ? "kg" : p.unit}</span></span>
                    <span className={`tabular font-medium ${num(p.stock_qty) <= num(p.low_stock_threshold) ? "text-red-600" : ""}`}>
                      {qty(p.stock_qty, p.unit, w)}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href={`/products?dept=${code}`} className="mt-3 inline-block text-sm font-medium text-primary-700 hover:underline">Manage products</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{w ? "Butchers" : "Bar staff"}</CardTitle></CardHeader>
            <CardContent>
              <ul className="text-sm">
                {(employees ?? []).map((e) => (
                  <li key={e.id} className="flex justify-between py-1">{e.full_name}{e.active ? null : <Badge variant="neutral">Inactive</Badge>}</li>
                ))}
              </ul>
              <Link href="/employees" className="mt-2 inline-block text-sm font-medium text-primary-700 hover:underline">Manage employees</Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
