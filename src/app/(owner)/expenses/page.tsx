import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { kigaliToday, resolveRange } from "@/lib/dates";
import { formatDate, money, num } from "@/lib/format";
import { EXPENSE_CATEGORY, PAYMENT_METHOD } from "@/lib/labels";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ActionButton } from "@/components/forms/simple-action";
import { ApprovalBadge, DeptBadge } from "@/components/status-badge";
import { createExpense, reviewExpense, voidExpense } from "@/app/actions/owner";
import type { Expense, ExpenseCategory } from "@/lib/types";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage(props: PageProps<"/expenses">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const range = resolveRange({ range: sp.range ?? "month", from: sp.from, to: sp.to });
  const supabase = await createClient();
  const { data } = await supabase
    .from("expenses").select("*").gte("expense_date", range.from).lte("expense_date", range.to)
    .order("expense_date", { ascending: false }).order("created_at", { ascending: false });
  const list = (data ?? []) as Expense[];
  const approved = list.filter((e) => e.status === "approved");
  const sum = (d: number | null) => approved.filter((e) => e.department_id === d).reduce((a, e) => a + num(e.amount), 0);

  return (
    <>
      <PageHeader title="Expenses" description="Shared expenses (no department) are deducted once, in the combined report." />
      <Card className="mb-6">
        <CardHeader><CardTitle>Record an expense</CardTitle></CardHeader>
        <CardContent>
          <ActionForm action={createExpense} resetOnSuccess className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Date"><Input type="date" name="expense_date" defaultValue={kigaliToday()} required /></Field>
            <Field label="Department">
              <Select name="department_id" defaultValue=""><option value="">Shared (whole business)</option><option value="1">Bar</option><option value="2">Butchery</option></Select>
            </Field>
            <Field label="Category">
              <Select name="category">{(Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY[c]}</option>)}</Select>
            </Field>
            <Field label="Description"><Input name="description" required /></Field>
            <Field label="Amount (RWF)"><NumberInput name="amount" required /></Field>
            <Field label="Paid with">
              <Select name="payment_method"><option value="cash">Cash</option><option value="momo">Mobile Money</option><option value="bank">Bank</option></Select>
            </Field>
            <div className="sm:col-span-2 lg:col-span-3"><SubmitButton>Record expense</SubmitButton></div>
          </ActionForm>
        </CardContent>
      </Card>

      <div className="mb-4"><RangeFilter basePath="/expenses" current={range.key} from={range.from} to={range.to} /></div>
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total" value={money(approved.reduce((a, e) => a + num(e.amount), 0))} />
        <StatCard label="Bar" value={money(sum(1))} tone="bar" />
        <StatCard label="Butchery" value={money(sum(2))} tone="butchery" />
        <StatCard label="Shared" value={money(sum(null))} />
      </div>
      <Card>
        <CardHeader><CardTitle>Expenses</CardTitle><CardDescription>{range.label}</CardDescription></CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead><TR><TH>Date</TH><TH>Dept</TH><TH>Category</TH><TH>Description</TH><TH>Paid with</TH><TH className="text-right">Amount</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {list.length === 0 ? <TR><TD colSpan={8} className="py-6 text-center text-muted">No expenses in this period.</TD></TR> : null}
              {list.map((e) => (
                <TR key={e.id} className={e.status === "rejected" ? "opacity-50" : ""}>
                  <TD>{formatDate(e.expense_date)}</TD>
                  <TD><DeptBadge departmentId={e.department_id} /></TD>
                  <TD>{EXPENSE_CATEGORY[e.category]}</TD>
                  <TD>{e.description}{e.session_id ? <Link href={`/sessions/${e.session_id}`} className="ml-2 text-xs text-primary-700 hover:underline">session</Link> : null}</TD>
                  <TD>{PAYMENT_METHOD[e.payment_method]}</TD>
                  <TD className="tabular text-right font-medium">{money(e.amount, false)}</TD>
                  <TD><ApprovalBadge status={e.status} /></TD>
                  <TD>
                    {e.status === "pending" ? (
                      <div className="flex gap-1">
                        <ActionButton action={reviewExpense} fields={{ id: e.id, decision: "approve" }} variant="success">Approve</ActionButton>
                        <ActionButton action={reviewExpense} fields={{ id: e.id, decision: "reject" }}>Reject</ActionButton>
                      </div>
                    ) : e.status === "approved" && !e.session_id ? (
                      <ActionButton action={voidExpense} fields={{ id: e.id }} variant="ghost" confirm="Remove this expense from the totals?">Remove</ActionButton>
                    ) : null}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
