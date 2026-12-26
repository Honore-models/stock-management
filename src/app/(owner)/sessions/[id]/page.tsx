import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Info } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { availableQty, getSessionDetail, reconciliation } from "@/lib/queries";
import { formatDate, formatDateTime, money, num, qty, signedMoney } from "@/lib/format";
import { ADJUSTMENT_TYPE, BAR_ADJUSTMENTS, BUTCHERY_ADJUSTMENTS, EXPENSE_CATEGORY, PAYMENT_KIND, PAYMENT_METHOD } from "@/lib/labels";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ActionButton } from "@/components/forms/simple-action";
import {
  ApprovalBadge, DeptBadge, DiscrepancyBadge, LineStatusBadge, PaymentStatusBadge, SessionStatusBadge,
} from "@/components/status-badge";
import { CloseSessionForm } from "@/components/session/close-session-form";
import { PrintButton } from "@/components/print-button";
import { AddStockForm } from "@/components/session/add-stock-form";
import {
  confirmPayment, correctClosedItem, correctClosedPayment, disputePayment, editClosingItem, ownerAdjustment,
  recordOwnerPayment, resolveDiscrepancy, returnStock, returnToEmployee, reviewAdjustment, reviewCorrectionRequest,
  reviewCreditSale, reviewExpense, updateSessionMoney,
} from "@/app/actions/owner";

export const metadata: Metadata = { title: "Session" };

export default async function SessionPage(props: PageProps<"/sessions/[id]">) {
  const { id } = await props.params;
  const detail = await getSessionDetail(id);
  if (!detail) notFound();
  const { session: s, items, payments, adjustments, discrepancies, credit, expenses, corrections } = detail;
  const w = s.department_id === 2;
  const isOpen = s.status === "open";
  const isSubmitted = s.status === "submitted";
  const isClosed = s.status === "closed";
  const rec = reconciliation(detail);

  const supabase = await createClient();
  const { data: storeProducts } = isOpen
    ? await supabase.from("products").select("id, name, unit, selling_price, stock_qty, department_id")
        .eq("department_id", s.department_id).eq("active", true).gt("stock_qty", 0).order("name")
    : { data: [] };

  const discByItem = new Map(discrepancies.map((d) => [d.session_item_id, d]));
  const losses =
    adjustments.filter((a) => a.status === "approved" && a.adjustment_type !== "return_to_owner").reduce((a, x) => a + num(x.quantity) * num(x.unit_cost), 0) +
    discrepancies.filter((d) => d.status === "recorded_as_loss").reduce((a, d) => a + num(d.quantity) * num(d.unit_cost), 0) +
    items.reduce((a, i) => a + num(i.spoiled_qty) * num(i.unit_cost), 0);
  const potential = items.reduce((a, i) => a + availableQty(i) * num(i.unit_price), 0);
  const unit = (i: (typeof items)[number]) => i.product.unit;

  const blockers: string[] = [];
  if (adjustments.some((a) => a.status === "pending")) blockers.push("Approve or reject the pending stock adjustments.");
  if (discrepancies.some((d) => d.status === "open")) blockers.push("Resolve the open stock discrepancies.");
  if (payments.some((p) => p.status === "submitted")) blockers.push("Confirm or dispute every submitted payment.");
  if (credit.some((c) => c.status === "pending") || expenses.some((e) => e.status === "pending")) blockers.push("Review pending credit sales and expenses.");
  if (payments.filter((p) => p.kind !== "direct_to_owner").length === 0) blockers.push("No payment has been recorded yet — the employee should submit one, or record it below.");

  const adjTypes = w ? BUTCHERY_ADJUSTMENTS : BAR_ADJUSTMENTS;

  return (
    <>
      <Link href="/sessions" className="no-print mb-3 inline-flex items-center gap-1 text-sm text-primary-700 hover:underline">
        <ArrowLeft className="size-4" /> Sessions
      </Link>
      <PageHeader
        accent={w ? "butchery" : "bar"}
        title={`${s.employee?.full_name ?? "Employee"} · ${formatDate(s.business_date)}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <DeptBadge departmentId={s.department_id} />
            <SessionStatusBadge status={s.status} />
            <PaymentStatusBadge status={s.payment_status} />
            {s.received_confirmed_at ? <span className="text-xs">Stock receipt confirmed {formatDateTime(s.received_confirmed_at)}</span> : <Badge variant="warning">Receipt not confirmed</Badge>}
          </span>
        }
        actions={<PrintButton />}
      />

      {s.has_inferred_sales && !isClosed ? (
        <p className="mb-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Info className="mt-0.5 size-4 shrink-0" />
          Some sales are <strong>inferred from the stock count</strong> (no sales were recorded). Missing stock is not necessarily sold stock — check the counts before closing.
        </p>
      ) : null}

      {/* ---------------------------------------------------------------- Stock */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Stock and sales</CardTitle>
          <CardDescription>
            Sold = given + added − returned − removals − remaining. Potential sales value of stock given: {money(potential)}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead>
              <TR>
                <TH>Product</TH><TH className="text-right">Price</TH><TH className="text-right">Given</TH><TH className="text-right">Added</TH>
                <TH className="text-right">Returned</TH><TH className="text-right">Removals</TH><TH className="text-right">Recorded sales</TH>
                <TH className="text-right">Remaining</TH><TH className="text-right">Sold</TH><TH className="text-right">Discrepancy</TH><TH className="text-right">Revenue</TH>
              </TR>
            </THead>
            <TBody>
              {items.map((i) => {
                const d = discByItem.get(i.id);
                return (
                  <TR key={i.id}>
                    <TD className="font-medium">{i.product.name}{i.sold_is_inferred && i.remaining_qty !== null ? <Badge variant="warning" className="ml-2">inferred</Badge> : null}</TD>
                    <TD className="tabular text-right">{money(i.unit_price, false)}</TD>
                    <TD className="tabular text-right">{qty(i.opening_qty, null, w)}</TD>
                    <TD className="tabular text-right">{qty(i.added_qty, null, w)}</TD>
                    <TD className="tabular text-right">{qty(i.returned_qty, null, w)}</TD>
                    <TD className="tabular text-right">{qty(i.removed_qty, null, w)}</TD>
                    <TD className="tabular text-right">{qty(i.recorded_sales_qty, null, w)}</TD>
                    <TD className="tabular text-right">{i.remaining_qty === null ? "—" : qty(i.remaining_qty, null, w)}</TD>
                    <TD className="tabular text-right font-semibold">{i.sold_qty === null ? "—" : qty(i.sold_qty, null, w)}</TD>
                    <TD className={`tabular text-right ${num(i.discrepancy_qty) !== 0 ? "font-semibold text-red-600" : "text-muted"}`}>
                      {num(i.discrepancy_qty) !== 0 ? qty(i.discrepancy_qty, null, w) : "0"}
                      {d && d.status !== "corrected" && num(d.quantity) !== 0 ? <div><DiscrepancyBadge status={d.status} /></div> : null}
                    </TD>
                    <TD className="tabular text-right">{i.sold_qty === null ? "—" : money(num(i.sold_qty) * num(i.unit_price), false)}</TD>
                  </TR>
                );
              })}
            </TBody>
            {!isOpen ? (
              <TFoot>
                <TR>
                  <TD colSpan={8}>Total</TD>
                  <TD className="tabular text-right">{qty(items.reduce((a, i) => a + num(i.sold_qty), 0), null, w)}</TD>
                  <TD />
                  <TD className="tabular text-right">{money(s.revenue, false)}</TD>
                </TR>
              </TFoot>
            ) : null}
          </Table>

          {isClosed ? (
            <div className="px-4 pt-3 text-xs text-muted">
              Carried forward to store:{" "}
              {items.filter((i) => num(i.carry_forward_qty) > 0).map((i) => `${i.product.name} ${qty(i.carry_forward_qty, unit(i), w)}`).join(", ") || "nothing"}
              {items.some((i) => num(i.spoiled_qty) > 0) ? ` · Spoiled at closing: ${items.filter((i) => num(i.spoiled_qty) > 0).map((i) => `${i.product.name} ${qty(i.spoiled_qty, unit(i), w)}`).join(", ")}` : ""}
            </div>
          ) : null}

          {/* Owner tools per state */}
          <div className="no-print mt-4 grid gap-4 px-4 lg:grid-cols-2">
            {isOpen ? (
              <>
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary-700">Add more stock during the day</summary>
                  <div className="mt-3">
                    <AddStockForm
                      sessionId={s.id}
                      products={(storeProducts ?? []).map((p) => ({ ...p, selling_price: num(p.selling_price), stock_qty: num(p.stock_qty) }))}
                    />
                  </div>
                </details>
                <details className="rounded-lg border border-border p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-primary-700">Return stock to the store</summary>
                  <ActionForm action={returnStock} resetOnSuccess className="mt-3 grid gap-3 sm:grid-cols-3">
                    <input type="hidden" name="session_id" value={s.id} />
                    <Field label="Product">
                      <Select name="product_id" required>
                        {items.map((i) => <option key={i.id} value={i.product_id}>{i.product.name}</option>)}
                      </Select>
                    </Field>
                    <Field label="Quantity"><NumberInput name="quantity" decimals={w} required /></Field>
                    <Field label="Note"><Input name="note" /></Field>
                    <div className="sm:col-span-3"><SubmitButton variant="secondary">Return to store</SubmitButton></div>
                  </ActionForm>
                </details>
              </>
            ) : null}

            {isSubmitted ? (
              <details className="rounded-lg border border-border p-3 lg:col-span-2">
                <summary className="cursor-pointer text-sm font-semibold text-primary-700">Correct the closing count before closing</summary>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {items.map((i) => (
                    <ActionForm key={i.id} action={editClosingItem} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3">
                      <input type="hidden" name="item_id" value={i.id} />
                      <p className="col-span-2 text-sm font-semibold">{i.product.name}</p>
                      <Field label="Remaining"><NumberInput name="remaining_qty" decimals={w} defaultValue={String(num(i.remaining_qty))} /></Field>
                      <Field label="Sold (blank = infer)"><NumberInput name="declared_sold_qty" decimals={w} defaultValue={i.declared_sold_qty === null ? "" : String(num(i.declared_sold_qty))} /></Field>
                      <Field label="Reason" className="col-span-2"><Input name="reason" required /></Field>
                      <div className="col-span-2"><SubmitButton size="sm" variant="secondary">Update count</SubmitButton></div>
                    </ActionForm>
                  ))}
                </div>
                <ActionForm action={returnToEmployee} className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                  <input type="hidden" name="session_id" value={s.id} />
                  <Field label="Or send back to the employee to recount" className="min-w-64 flex-1"><Input name="reason" required placeholder="Reason" /></Field>
                  <SubmitButton variant="outline">Return to employee</SubmitButton>
                </ActionForm>
              </details>
            ) : null}

            {isClosed ? (
              <details className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 lg:col-span-2">
                <summary className="cursor-pointer text-sm font-semibold text-amber-800">Correct this closed session (audited)</summary>
                <p className="mt-2 text-xs text-muted">Every correction stores the previous value, the new value, your reason and the time in the activity log.</p>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {items.map((i) => (
                    <ActionForm key={i.id} action={correctClosedItem} className="grid grid-cols-2 gap-2 rounded-lg bg-white p-3 sm:grid-cols-3">
                      <input type="hidden" name="item_id" value={i.id} />
                      <p className="col-span-2 text-sm font-semibold sm:col-span-3">{i.product.name} <span className="font-normal text-muted">· held {qty(availableQty(i) - num(i.removed_qty), unit(i), w)}</span></p>
                      <Field label="Sold"><NumberInput name="sold_qty" decimals={w} defaultValue={String(num(i.sold_qty))} /></Field>
                      <Field label="Carried fwd"><NumberInput name="carry_forward_qty" decimals={w} defaultValue={String(num(i.carry_forward_qty))} /></Field>
                      <Field label="Spoiled"><NumberInput name="spoiled_qty" decimals={w} defaultValue={String(num(i.spoiled_qty))} /></Field>
                      <Field label="Price"><NumberInput name="unit_price" decimals defaultValue={String(num(i.unit_price))} /></Field>
                      <Field label="Cost"><NumberInput name="unit_cost" decimals defaultValue={String(num(i.unit_cost))} /></Field>
                      <Field label="Reason" className="col-span-2 sm:col-span-3"><Input name="reason" required /></Field>
                      <div className="col-span-2 sm:col-span-3"><SubmitButton size="sm" variant="outline">Save correction</SubmitButton></div>
                    </ActionForm>
                  ))}
                </div>
              </details>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        {/* ------------------------------------------------------ Adjustments */}
        <Card>
          <CardHeader>
            <CardTitle>Waste, damage and other removals</CardTitle>
            <CardDescription>Only approved removals reduce the stock the employee must account for.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {adjustments.length === 0 ? <p className="text-sm text-muted">Nothing reported.</p> : null}
            {adjustments.map((a) => (
              <div key={a.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{a.product.name} · {ADJUSTMENT_TYPE[a.adjustment_type]} · {qty(a.quantity, a.product.unit, w)}</span>
                  <ApprovalBadge status={a.status} />
                </div>
                <p className="mt-1 text-muted">“{a.reason}” · value {money(num(a.quantity) * num(a.unit_cost))} at cost</p>
                {a.status === "pending" && !isClosed ? (
                  <div className="mt-2 flex gap-2">
                    <ActionButton action={reviewAdjustment} fields={{ id: a.id, decision: "approve" }} variant="success">Approve</ActionButton>
                    <ActionButton action={reviewAdjustment} fields={{ id: a.id, decision: "reject" }} variant="outline">Reject</ActionButton>
                  </div>
                ) : null}
              </div>
            ))}
            {!isClosed ? (
              <details className="no-print rounded-lg bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-primary-700">Record a removal (approved immediately)</summary>
                <ActionForm action={ownerAdjustment} resetOnSuccess className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="session_id" value={s.id} />
                  <Field label="Product"><Select name="product_id">{items.map((i) => <option key={i.id} value={i.product_id}>{i.product.name}</option>)}</Select></Field>
                  <Field label="Type"><Select name="adjustment_type">{adjTypes.map((t) => <option key={t} value={t}>{ADJUSTMENT_TYPE[t]}</option>)}</Select></Field>
                  <Field label="Quantity"><NumberInput name="quantity" decimals={w} required /></Field>
                  <Field label="Reason"><Input name="reason" required /></Field>
                  <div className="sm:col-span-2"><SubmitButton size="sm">Record</SubmitButton></div>
                </ActionForm>
              </details>
            ) : null}
          </CardContent>
        </Card>

        {/* ---------------------------------------------------- Discrepancies */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-red-500" /> Stock discrepancies</CardTitle>
            <CardDescription>Stock that is missing (or extra) compared with the recorded sales and removals.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {discrepancies.filter((d) => d.status !== "corrected").length === 0 ? <p className="text-sm text-muted">No discrepancies.</p> : null}
            {discrepancies.filter((d) => d.status !== "corrected").map((d) => {
              const item = items.find((i) => i.id === d.session_item_id);
              const missing = num(d.quantity) > 0;
              return (
                <div key={d.id} className="rounded-lg border border-red-200 bg-red-50/40 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {item?.product.name}: {missing ? "missing" : "extra"} {qty(Math.abs(num(d.quantity)), item?.product.unit, w)}
                    </span>
                    <DiscrepancyBadge status={d.status} />
                  </div>
                  <p className="mt-1 text-muted">
                    Worth {money(Math.abs(num(d.quantity)) * num(d.unit_price))} at selling price / {money(Math.abs(num(d.quantity)) * num(d.unit_cost))} at cost
                    {d.resolution_note ? ` · “${d.resolution_note}”` : ""}
                  </p>
                  {d.status === "open" && isSubmitted ? (
                    missing ? (
                      <ActionForm action={resolveDiscrepancy} className="no-print mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                        <input type="hidden" name="id" value={d.id} />
                        <Input name="note" placeholder="Explanation (required)" required />
                        <div className="flex gap-2">
                          <SubmitButton size="sm" variant="secondary" name="resolution" value="charged_as_sale">Charge as sale</SubmitButton>
                          <SubmitButton size="sm" variant="destructive" name="resolution" value="recorded_as_loss">Record as loss</SubmitButton>
                        </div>
                      </ActionForm>
                    ) : (
                      <p className="mt-2 text-xs text-red-700">More stock was counted than possible. Correct the count above or return the session to the employee.</p>
                    )
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* --------------------------------------------------------- Payments */}
      <div className="mb-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Daily closing report</CardTitle>
            <CardDescription>What the employee is expected to hand over</CardDescription>
          </CardHeader>
          <CardContent>
            {isOpen ? (
              <p className="text-sm text-muted">Figures appear after the employee submits closing stock.</p>
            ) : (
              <dl className="tabular divide-y divide-border text-sm">
                {[
                  ["Total sales revenue", money(rec.revenue)],
                  ["+ Opening cash float", money(rec.openingFloat)],
                  ["− Paid directly to owner", money(rec.direct)],
                  ["− Unpaid credit sales", money(rec.credit)],
                  ["− Approved cash expenses", money(rec.expenses)],
                  ["− Float kept for tomorrow", money(rec.floatRetained)],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-1.5"><dt className="text-muted">{k}</dt><dd>{v}</dd></div>
                ))}
                <div className="flex justify-between py-2 font-semibold"><dt>Expected total handover</dt><dd>{money(rec.expectedTotal)}</dd></div>
                <div className="flex justify-between py-1.5"><dt className="text-muted">of which MoMo received by employee</dt><dd>{money(rec.expectedMomo)}</dd></div>
                <div className="flex justify-between py-1.5 font-semibold"><dt>Expected cash handover</dt><dd>{money(rec.expectedCash)}</dd></div>
                <div className="flex justify-between py-1.5"><dt className="text-muted">Cash confirmed (incl. bank)</dt><dd>{money(rec.cashConfirmed)}</dd></div>
                <div className={`flex justify-between py-1.5 font-semibold ${rec.cashDifference < 0 ? "text-red-600" : rec.cashDifference > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                  <dt>Cash difference</dt><dd>{signedMoney(rec.cashDifference)}</dd>
                </div>
                <div className="flex justify-between py-1.5"><dt className="text-muted">MoMo confirmed</dt><dd>{money(rec.momoConfirmed)}</dd></div>
                <div className={`flex justify-between py-1.5 font-semibold ${rec.momoDifference < 0 ? "text-red-600" : rec.momoDifference > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                  <dt>MoMo difference</dt><dd>{signedMoney(rec.momoDifference)}</dd>
                </div>
                {rec.pendingExpenses > 0 ? <p className="pt-2 text-xs text-amber-700">{money(rec.pendingExpenses)} of expenses are waiting for approval and are not yet deducted.</p> : null}
              </dl>
            )}
            {!isClosed ? (
              <details className="no-print mt-3 rounded-lg bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-primary-700">Edit float / MoMo figures</summary>
                <ActionForm action={updateSessionMoney} className="mt-3 grid gap-2 sm:grid-cols-3">
                  <input type="hidden" name="session_id" value={s.id} />
                  <Field label="Opening float"><NumberInput name="opening_float" defaultValue={String(num(s.opening_float))} /></Field>
                  <Field label="Float kept"><NumberInput name="float_retained" defaultValue={String(num(s.float_retained))} /></Field>
                  <Field label="MoMo received"><NumberInput name="momo_received" defaultValue={String(num(s.momo_received))} /></Field>
                  <Field label="Reason" className="sm:col-span-3"><Input name="reason" /></Field>
                  <div className="sm:col-span-3"><SubmitButton size="sm" variant="secondary">Save</SubmitButton></div>
                </ActionForm>
              </details>
            ) : null}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Payments</CardTitle>
            <CardDescription>A submitted payment is not money received until you confirm it.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {payments.length === 0 ? <p className="text-sm text-muted">No payments submitted yet.</p> : null}
            {payments.map((p) => (
              <div key={p.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{PAYMENT_KIND[p.kind]} · {PAYMENT_METHOD[p.method]}</span>
                  <LineStatusBadge status={p.status} />
                </div>
                <p className="tabular mt-1">
                  Submitted <strong>{money(p.amount)}</strong>
                  {p.status === "confirmed" ? <> · received <strong className="text-emerald-700">{money(p.confirmed_amount)}</strong></> : null}
                  {p.reference ? <span className="text-muted"> · ref {p.reference}</span> : null}
                </p>
                {p.note ? <p className="text-xs text-muted">“{p.note}”</p> : null}
                {p.status === "submitted" && !isClosed ? (
                  <div className="no-print mt-2 grid gap-2 sm:grid-cols-2">
                    <ActionForm action={confirmPayment} className="flex items-end gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <Field label="Amount actually received" className="flex-1"><NumberInput name="received" defaultValue={String(num(p.amount))} /></Field>
                      <SubmitButton size="default" variant="success">Confirm</SubmitButton>
                    </ActionForm>
                    <ActionForm action={disputePayment} className="flex items-end gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <Field label="Dispute reason" className="flex-1"><Input name="note" required /></Field>
                      <SubmitButton size="default" variant="outline">Dispute</SubmitButton>
                    </ActionForm>
                  </div>
                ) : null}
                {isClosed && p.kind !== "direct_to_owner" ? (
                  <details className="no-print mt-2 text-xs">
                    <summary className="cursor-pointer text-amber-800">Correct (audited)</summary>
                    <ActionForm action={correctClosedPayment} className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
                      <input type="hidden" name="id" value={p.id} />
                      <NumberInput name="received" defaultValue={String(num(p.confirmed_amount ?? p.amount))} aria-label="Amount received" />
                      <Input name="reason" placeholder="Reason" required />
                      <SubmitButton size="sm" variant="outline">Save</SubmitButton>
                    </ActionForm>
                  </details>
                ) : null}
              </div>
            ))}

            {credit.length ? (
              <div>
                <p className="mb-1 text-sm font-semibold">Credit sales (customer owes the business)</p>
                {credit.map((c) => (
                  <div key={c.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm">
                    <span>{c.customer_name}{c.customer_phone ? ` (${c.customer_phone})` : ""} · <strong>{money(c.amount)}</strong></span>
                    <span className="flex items-center gap-2">
                      <ApprovalBadge status={c.status} />
                      {c.status === "pending" && !isClosed ? (
                        <>
                          <ActionButton action={reviewCreditSale} fields={{ id: c.id, decision: "approve" }} variant="success">Accept</ActionButton>
                          <ActionButton action={reviewCreditSale} fields={{ id: c.id, decision: "reject" }}>Reject</ActionButton>
                        </>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {expenses.length ? (
              <div>
                <p className="mb-1 text-sm font-semibold">Expenses paid from the employee&apos;s cash</p>
                {expenses.map((e) => (
                  <div key={e.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm">
                    <span>{EXPENSE_CATEGORY[e.category]} · {e.description} · <strong>{money(e.amount)}</strong></span>
                    <span className="flex items-center gap-2">
                      <ApprovalBadge status={e.status} />
                      {e.status === "pending" && !isClosed ? (
                        <>
                          <ActionButton action={reviewExpense} fields={{ id: e.id, decision: "approve" }} variant="success">Approve</ActionButton>
                          <ActionButton action={reviewExpense} fields={{ id: e.id, decision: "reject" }}>Reject</ActionButton>
                        </>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {!isClosed ? (
              <details className="no-print rounded-lg bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-primary-700">Record money you received</summary>
                <ActionForm action={recordOwnerPayment} resetOnSuccess className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="session_id" value={s.id} />
                  <Field label="Type">
                    <Select name="kind">
                      <option value="cash_handover">Cash handed over by employee</option>
                      <option value="momo_transfer">MoMo sent by employee</option>
                      <option value="bank_transfer">Bank transfer by employee</option>
                      <option value="direct_to_owner">Customer paid me directly</option>
                    </Select>
                  </Field>
                  <Field label="Method">
                    <Select name="method"><option value="cash">Cash</option><option value="momo">Mobile Money</option><option value="bank">Bank</option></Select>
                  </Field>
                  <Field label="Amount (RWF)"><NumberInput name="amount" required /></Field>
                  <Field label="Reference"><Input name="reference" /></Field>
                  <Field label="Note" className="sm:col-span-2"><Input name="note" /></Field>
                  <div className="sm:col-span-2"><SubmitButton size="sm">Record as received</SubmitButton></div>
                </ActionForm>
              </details>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* ------------------------------------------------------ Profit / close */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Session profit</CardTitle><CardDescription>Before shared operating expenses</CardDescription></CardHeader>
          <CardContent>
            <dl className="tabular divide-y divide-border text-sm">
              <div className="flex justify-between py-1.5"><dt className="text-muted">Revenue</dt><dd>{money(s.revenue)}</dd></div>
              <div className="flex justify-between py-1.5"><dt className="text-muted">Cost of goods sold</dt><dd>{money(s.cogs)}</dd></div>
              <div className="flex justify-between py-1.5 font-semibold"><dt>Gross profit</dt><dd>{money(num(s.revenue) - num(s.cogs))}</dd></div>
              <div className="flex justify-between py-1.5"><dt className="text-muted">Stock losses (at cost)</dt><dd>{money(losses)}</dd></div>
              <div className="flex justify-between py-1.5"><dt className="text-muted">Expenses from this session</dt><dd>{money(rec.expenses)}</dd></div>
              <div className={`flex justify-between py-2 font-bold ${num(s.revenue) - num(s.cogs) - losses - rec.expenses < 0 ? "text-red-600" : "text-emerald-700"}`}>
                <dt>Profit after recorded costs</dt><dd>{money(num(s.revenue) - num(s.cogs) - losses - rec.expenses)}</dd>
              </div>
            </dl>
            {s.employee_notes ? <p className="mt-3 rounded-lg bg-slate-50 p-2 text-sm"><strong>Employee note:</strong> {s.employee_notes}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{isClosed ? "Session closed" : "Close the session"}</CardTitle>
            <CardDescription>
              {isClosed ? `Closed ${formatDateTime(s.closed_at)}. Corrections are logged.` : isOpen ? "The employee must submit closing stock first." : "Check counts, payments and adjustments, then close."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isSubmitted ? (
              <CloseSessionForm
                sessionId={s.id}
                isWeight={w}
                blockers={blockers}
                items={items.map((i) => ({ product_id: i.product_id, name: i.product.name, unit: i.product.unit, remaining: num(i.remaining_qty) }))}
              />
            ) : null}
            {corrections.length ? (
              <div className="mt-4">
                <p className="mb-2 text-sm font-semibold">Correction requests from the employee</p>
                {corrections.map((c) => (
                  <div key={c.id} className="mb-2 rounded-lg border border-border p-2 text-sm">
                    <p>“{c.description}”</p>
                    <p className="text-xs text-muted">{formatDateTime(c.created_at)} · {c.status}{c.review_note ? ` · ${c.review_note}` : ""}</p>
                    {c.status === "pending" ? (
                      <div className="mt-2 flex gap-2">
                        <ActionButton action={reviewCorrectionRequest} fields={{ id: c.id, decision: "approve" }} variant="success">Mark done</ActionButton>
                        <ActionButton action={reviewCorrectionRequest} fields={{ id: c.id, decision: "reject" }}>Reject</ActionButton>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
