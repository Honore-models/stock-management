import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDate, money, num } from "@/lib/format";
import { PAYMENT_KIND, PAYMENT_METHOD } from "@/lib/labels";
import { PageHeader, EmptyState } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { DeptBadge, PaymentStatusBadge } from "@/components/status-badge";
import { confirmPayment, disputePayment, recordCreditRepayment } from "@/app/actions/owner";
import type { CreditSale, DailySession, Payment } from "@/lib/types";

export const metadata: Metadata = { title: "Payments" };

type S = DailySession & { employee: { full_name: string } | null; payments: Payment[] };

export default async function PaymentsPage() {
  const supabase = await createClient();
  const [{ data: pending }, { data: issues }, { data: credit }] = await Promise.all([
    supabase
      .from("payments")
      .select("*, session:daily_sessions(id, business_date, department_id, status, employee:profiles!daily_sessions_employee_id_fkey(full_name))")
      .eq("status", "submitted")
      .order("created_at"),
    supabase
      .from("daily_sessions")
      .select("*, employee:profiles!daily_sessions_employee_id_fkey(full_name), payments(*)")
      .in("payment_status", ["pending", "partially_paid", "discrepancy", "submitted"])
      .neq("status", "open")
      .order("business_date", { ascending: false })
      .limit(100),
    supabase.from("credit_sales").select("*").eq("status", "approved").order("business_date", { ascending: false }),
  ]);
  const sessions = (issues ?? []) as S[];
  const openCredit = ((credit ?? []) as CreditSale[]).filter((c) => num(c.amount_paid) < num(c.amount));
  const creditTotal = openCredit.reduce((a, c) => a + num(c.amount) - num(c.amount_paid), 0);
  const shortfall = (s: S) =>
    num(s.expected_cash) + num(s.expected_momo) -
    s.payments.filter((p) => p.kind !== "direct_to_owner" && p.status === "confirmed").reduce((a, p) => a + num(p.confirmed_amount), 0);
  const totalShort = sessions.reduce((a, s) => a + Math.max(0, shortfall(s)), 0);

  return (
    <>
      <PageHeader title="Payments" description="Confirm handovers, review discrepancies and track customer credit." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Awaiting confirmation" value={(pending ?? []).length} tone={(pending ?? []).length ? "warning" : "default"} sub={money((pending ?? []).reduce((a, p) => a + num(p.amount), 0))} />
        <StatCard label="Outstanding from employees" value={money(totalShort)} tone={totalShort > 0 ? "negative" : "default"} sub={`${sessions.length} session(s)`} />
        <StatCard label="Unpaid customer credit" value={money(creditTotal)} tone={creditTotal > 0 ? "warning" : "default"} sub={`${openCredit.length} customer balance(s)`} />
      </div>

      <Card className="mb-6">
        <CardHeader><CardTitle>Submitted payments to confirm</CardTitle><CardDescription>Enter what you actually received. A different amount creates a discrepancy.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {(pending ?? []).length === 0 ? <EmptyState title="Nothing to confirm" /> : null}
          {(pending ?? []).map((p) => (
            <div key={p.id} className="grid gap-3 rounded-lg border border-border p-3 lg:grid-cols-[1fr_auto_auto] lg:items-end">
              <div className="text-sm">
                <p className="font-medium">
                  <Link href={`/sessions/${p.session?.id}`} className="text-primary-700 hover:underline">{p.session?.employee?.full_name} · {formatDate(p.session?.business_date)}</Link>{" "}
                  <DeptBadge departmentId={p.session?.department_id ?? null} />
                </p>
                <p className="tabular">{PAYMENT_KIND[p.kind as Payment["kind"]]} · {PAYMENT_METHOD[p.method as Payment["method"]]} · <strong>{money(p.amount)}</strong>{p.reference ? ` · ref ${p.reference}` : ""}</p>
              </div>
              <ActionForm action={confirmPayment} className="flex items-end gap-2">
                <input type="hidden" name="id" value={p.id} />
                <Field label="Received"><NumberInput name="received" defaultValue={String(num(p.amount))} className="w-32" /></Field>
                <SubmitButton variant="success">Confirm</SubmitButton>
              </ActionForm>
              <ActionForm action={disputePayment} className="flex items-end gap-2">
                <input type="hidden" name="id" value={p.id} />
                <Field label="Dispute reason"><Input name="note" required className="w-48" /></Field>
                <SubmitButton variant="outline">Dispute</SubmitButton>
              </ActionForm>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader><CardTitle>Sessions not fully paid</CardTitle><CardDescription>Employee payment discrepancies are tracked separately from operating losses.</CardDescription></CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead><TR><TH>Date</TH><TH>Employee</TH><TH>Dept</TH><TH className="text-right">Expected</TH><TH className="text-right">Confirmed</TH><TH className="text-right">Difference</TH><TH>Status</TH></TR></THead>
            <TBody>
              {sessions.length === 0 ? <TR><TD colSpan={7} className="py-6 text-center text-muted">All submitted sessions are fully paid.</TD></TR> : null}
              {sessions.map((s) => {
                const expected = num(s.expected_cash) + num(s.expected_momo);
                const diff = -shortfall(s);
                return (
                  <TR key={s.id}>
                    <TD><Link href={`/sessions/${s.id}`} className="font-medium text-primary-700 hover:underline">{formatDate(s.business_date)}</Link></TD>
                    <TD>{s.employee?.full_name}</TD>
                    <TD><DeptBadge departmentId={s.department_id} /></TD>
                    <TD className="tabular text-right">{money(expected, false)}</TD>
                    <TD className="tabular text-right">{money(expected + diff, false)}</TD>
                    <TD className={`tabular text-right font-semibold ${diff < 0 ? "text-red-600" : diff > 0 ? "text-amber-700" : ""}`}>{money(diff, false)}</TD>
                    <TD><PaymentStatusBadge status={s.payment_status} /></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Customer credit balances</CardTitle><CardDescription>Unpaid credit is a receivable, not a loss.</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {openCredit.length === 0 ? <EmptyState title="No outstanding customer credit" /> : null}
          {openCredit.map((c) => (
            <div key={c.id} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="text-sm">
                <p className="font-medium">{c.customer_name} {c.customer_phone ? <span className="text-muted">· {c.customer_phone}</span> : null} <DeptBadge departmentId={c.department_id} /></p>
                <p className="tabular text-muted">{formatDate(c.business_date)} · {money(c.amount)} · paid {money(c.amount_paid)} · <strong className="text-ink">balance {money(num(c.amount) - num(c.amount_paid))}</strong></p>
              </div>
              <ActionForm action={recordCreditRepayment} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={c.id} />
                <Field label="Repayment"><NumberInput name="amount" className="w-28" required /></Field>
                <Field label="Method"><Select name="method" className="w-32"><option value="cash">Cash</option><option value="momo">MoMo</option><option value="bank">Bank</option></Select></Field>
                <SubmitButton variant="secondary">Record</SubmitButton>
              </ActionForm>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
