import type { Metadata } from "next";
import { requireEmployee } from "@/lib/auth";
import { getMyActiveSessionId, getSessionDetail, heldQty } from "@/lib/queries";
import { formatDateTime, money, qty } from "@/lib/format";
import { PAYMENT_METHOD } from "@/lib/labels";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { NoSession, StepHeader } from "@/components/employee/no-session";
import { recordSale, voidSale } from "@/app/actions/employee";

export const metadata: Metadata = { title: "Record sales" };

export default async function SalesPage() {
  const me = await requireEmployee();
  const id = await getMyActiveSessionId(me.id);
  if (!id) return <><StepHeader title="Record sales" /><NoSession /></>;
  const d = (await getSessionDetail(id))!;
  const w = d.session.department_id === 2;
  const open = d.session.status === "open";
  const active = d.sales.filter((s) => !s.voided);
  const total = active.reduce((a, s) => a + Number(s.amount), 0);
  const names = new Map(d.items.map((i) => [i.product_id, i.product]));

  return (
    <>
      <StepHeader title="Record sales">
        Optional. Recording sales during the day helps check your closing count. {w ? "Weights in kg, e.g. 1.25" : ""}
      </StepHeader>
      {open ? (
        <Card className="mb-4">
          <CardContent className="pt-4 sm:pt-4">
            <ActionForm action={recordSale} resetOnSuccess className="flex flex-col gap-3">
              <input type="hidden" name="session_id" value={id} />
              <Field label="Product">
                <Select name="product_id" required className="h-12">
                  {d.items.map((i) => (
                    <option key={i.id} value={i.product_id}>
                      {i.product.name} — {money(i.unit_price)} (left ≈ {qty(heldQty(i), null, w)})
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={w ? "Kilograms" : "Quantity"}><NumberInput name="quantity" decimals={w} required className="h-12 text-lg" /></Field>
                <Field label="Paid by">
                  <Select name="payment_method" className="h-12">
                    <option value="cash">Cash</option><option value="momo">Mobile Money</option><option value="bank">Bank</option><option value="credit">Credit</option>
                  </Select>
                </Field>
              </div>
              <SubmitButton size="xl" pendingText="Saving…">Save sale</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">Closing stock was submitted — sales can no longer be added.</p>}

      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">Today&apos;s recorded sales</h2>
        <span className="tabular text-sm font-semibold">{money(total)}</span>
      </div>
      <Card>
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {d.sales.length === 0 ? <p className="p-4 text-sm text-muted">No sales recorded.</p> : null}
          {d.sales.map((s) => (
            <div key={s.id} className={`px-4 py-3 ${s.voided ? "opacity-50" : ""}`}>
              <div className="flex justify-between gap-2">
                <span className="font-medium">{names.get(s.product_id)?.name} × {qty(s.quantity, null, w)}</span>
                <span className="tabular font-semibold">{money(s.amount)}</span>
              </div>
              <p className="text-xs text-muted">{formatDateTime(s.created_at)} · {PAYMENT_METHOD[s.payment_method]}{s.voided ? ` · cancelled: ${s.voided_reason}` : ""}</p>
              {!s.voided && open ? (
                <details className="mt-1 text-sm">
                  <summary className="cursor-pointer text-xs text-red-600">Cancel this sale</summary>
                  <ActionForm action={voidSale} className="mt-2 flex gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <Input name="reason" placeholder="Why?" required />
                    <SubmitButton variant="outline">Cancel</SubmitButton>
                  </ActionForm>
                </details>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
