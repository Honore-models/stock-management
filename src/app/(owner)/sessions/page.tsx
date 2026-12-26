import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveRange } from "@/lib/dates";
import { formatDate, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DeptBadge, PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import type { DailySession } from "@/lib/types";

export const metadata: Metadata = { title: "Daily sessions" };

export default async function SessionsPage(props: PageProps<"/sessions">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const status = ["open", "submitted", "closed"].includes(sp.status ?? "") ? sp.status : undefined;
  const dept = sp.dept === "bar" ? 1 : sp.dept === "butchery" ? 2 : undefined;
  const range = resolveRange({ range: sp.range ?? "month", from: sp.from, to: sp.to });

  const supabase = await createClient();
  let q = supabase
    .from("daily_sessions")
    .select("*, employee:profiles!daily_sessions_employee_id_fkey(full_name), stock_discrepancies(status)")
    .order("business_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  // Unclosed sessions always show regardless of date
  if (status) q = q.eq("status", status);
  if (status !== "open" && status !== "submitted") q = q.gte("business_date", range.from).lte("business_date", range.to);
  if (dept) q = q.eq("department_id", dept);
  const { data } = await q;
  const sessions = (data ?? []) as (DailySession & { employee: { full_name: string } | null; stock_discrepancies: { status: string }[] })[];

  const tab = (label: string, value?: string) => {
    const p = new URLSearchParams();
    if (value) p.set("status", value);
    if (sp.dept) p.set("dept", sp.dept);
    if (sp.range) p.set("range", sp.range);
    return (
      <Link
        href={`/sessions?${p}`}
        className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100", status === value && "bg-primary-700 text-white hover:bg-primary-700")}
      >
        {label}
      </Link>
    );
  };

  return (
    <>
      <PageHeader
        title="Daily sessions"
        description="Open, review and close each employee's day."
        actions={<Link href="/sessions/new" className={buttonVariants()}><Plus /> Open session</Link>}
      />
      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
            {tab("All")}{tab("Open", "open")}{tab("Awaiting review", "submitted")}{tab("Closed", "closed")}
          </div>
          <div className="flex gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
            {[["All depts", undefined], ["Bar", "bar"], ["Butchery", "butchery"]].map(([l, v]) => {
              const p = new URLSearchParams();
              if (status) p.set("status", status);
              if (v) p.set("dept", v);
              return (
                <Link key={l} href={`/sessions?${p}`} className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100", sp.dept === v && "bg-primary-700 text-white hover:bg-primary-700")}>{l}</Link>
              );
            })}
          </div>
        </div>
        <RangeFilter basePath="/sessions" current={range.key} from={range.from} to={range.to} extra={{ status, dept: sp.dept }} />
      </div>
      <Card>
        <CardContent className="px-0 pt-0 sm:px-0 sm:pt-0">
          <Table>
            <THead>
              <TR><TH>Date</TH><TH>Employee</TH><TH>Dept</TH><TH className="text-right">Revenue</TH><TH className="text-right">Expected handover</TH><TH>Stock</TH><TH>Payment</TH><TH>Flags</TH></TR>
            </THead>
            <TBody>
              {sessions.length === 0 ? <TR><TD colSpan={8} className="py-8 text-center text-muted">No sessions found.</TD></TR> : null}
              {sessions.map((s) => {
                const open = s.stock_discrepancies.filter((d) => d.status === "open").length;
                return (
                  <TR key={s.id}>
                    <TD><Link href={`/sessions/${s.id}`} className="font-medium text-primary-700 hover:underline">{formatDate(s.business_date)}</Link></TD>
                    <TD>{s.employee?.full_name}</TD>
                    <TD><DeptBadge departmentId={s.department_id} /></TD>
                    <TD className="tabular text-right">{s.status === "open" ? "—" : money(s.revenue, false)}</TD>
                    <TD className="tabular text-right">{s.status === "open" ? "—" : money(Number(s.expected_cash) + Number(s.expected_momo), false)}</TD>
                    <TD><SessionStatusBadge status={s.status} /></TD>
                    <TD><PaymentStatusBadge status={s.payment_status} /></TD>
                    <TD className="flex gap-1">
                      {open ? <Badge variant="danger">{open} discrepancy</Badge> : null}
                      {s.has_inferred_sales && s.status !== "closed" ? <Badge variant="warning">Inferred sales</Badge> : null}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
