"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, NumberInput, Select, Textarea } from "@/components/ui/input";
import { money, signedMoney } from "@/lib/format";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { ExpenseCategory } from "@/lib/types";
import { submitPayment } from "@/app/actions/employee";
import { useDraft } from "./use-draft";

type Credit = { customer_name: string; customer_phone: string; amount: string };
type Exp = { category: ExpenseCategory; description: string; amount: string };

interface Draft {
  cash: string; momo_received: string; momo_transferred: string; bank: string; direct_to_owner: string;
  float_retained: string; reference: string; note: string; credit: Credit[]; expenses: Exp[];
}

const n = (v: string) => {
  const x = Number((v ?? "").replace(/[,\s]/g, ""));
  return Number.isFinite(x) && x > 0 ? x : 0;
};

export function PaymentForm({
  sessionId, revenue, openingFloat, ownerDirect, allowCredit, initial,
}: {
  sessionId: string; revenue: number; openingFloat: number; ownerDirect: number; allowCredit: boolean; initial: Draft;
}) {
  const [d, setD, clear] = useDraft<Draft>(`payment:${sessionId}`, initial);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD((x) => ({ ...x, [k]: e.target.value }));

  const credit = d.credit.reduce((a, c) => a + n(c.amount), 0);
  const expenses = d.expenses.reduce((a, c) => a + n(c.amount), 0);
  const due = revenue + openingFloat - ownerDirect - n(d.direct_to_owner) - credit - expenses - n(d.float_retained);
  const expectedCash = due - n(d.momo_received);
  const cashDiff = n(d.cash) + n(d.bank) - expectedCash;
  const momoDiff = n(d.momo_transferred) - n(d.momo_received);

  const credits = d.credit.filter((c) => c.customer_name.trim() || n(c.amount)).map((c) => ({ customer_name: c.customer_name, customer_phone: c.customer_phone, amount: n(c.amount) }));
  const exps = d.expenses.filter((e) => e.description.trim() || n(e.amount)).map((e) => ({ category: e.category, description: e.description, amount: n(e.amount) }));

  const money0 = (label: string, k: keyof Draft, hint?: string) => (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <NumberInput className="h-12 text-lg" value={d[k] as string} onChange={set(k)} placeholder="0" />
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );

  return (
    <ActionForm
      action={submitPayment}
      onSuccess={() => clear()}
      confirm={`Submit payment? Cash ${money(n(d.cash))}, MoMo sent ${money(n(d.momo_transferred))}.`}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="session_id" value={sessionId} />
      {(["cash", "momo_received", "momo_transferred", "bank", "direct_to_owner", "float_retained", "reference", "note"] as const).map((k) => (
        <input key={k} type="hidden" name={k} value={d[k] as string} />
      ))}
      <input type="hidden" name="credit" value={JSON.stringify(credits)} />
      <input type="hidden" name="expenses" value={JSON.stringify(exps)} />

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:pt-4">
          <p className="font-semibold">Money you are handing over</p>
          {money0("Cash handed to the owner", "cash")}
          {money0("Bank transfer to the owner", "bank")}
          <div className="grid grid-cols-2 gap-3">
            {money0("MoMo received from customers", "momo_received", "On your phone")}
            {money0("MoMo sent to the owner", "momo_transferred")}
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            MoMo / bank reference (optional)
            <Input value={d.reference} onChange={set("reference")} />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:pt-4">
          <p className="font-semibold">Other</p>
          {money0("Customers paid the owner directly", "direct_to_owner", "Money the owner received, not you")}
          {money0("Cash float kept for tomorrow", "float_retained")}
        </CardContent>
      </Card>

      {allowCredit ? (
        <Card>
          <CardContent className="grid gap-3 pt-4 sm:pt-4">
            <p className="font-semibold">Credit sales (customer will pay later)</p>
            {d.credit.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2">
                <Input placeholder="Customer name" value={c.customer_name} onChange={(e) => setD((x) => ({ ...x, credit: x.credit.map((y, j) => (j === i ? { ...y, customer_name: e.target.value } : y)) }))} />
                <NumberInput placeholder="Amount" value={c.amount} onChange={(e) => setD((x) => ({ ...x, credit: x.credit.map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)) }))} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => setD((x) => ({ ...x, credit: x.credit.filter((_, j) => j !== i) }))}><Trash2 /></Button>
                <Input className="col-span-2" placeholder="Phone (optional)" type="tel" value={c.customer_phone} onChange={(e) => setD((x) => ({ ...x, credit: x.credit.map((y, j) => (j === i ? { ...y, customer_phone: e.target.value } : y)) }))} />
              </div>
            ))}
            <Button type="button" variant="outline" onClick={() => setD((x) => ({ ...x, credit: [...x.credit, { customer_name: "", customer_phone: "", amount: "" }] }))}><Plus /> Add credit sale</Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:pt-4">
          <p className="font-semibold">Expenses paid from today&apos;s cash</p>
          {d.expenses.map((e, i) => (
            <div key={i} className="grid grid-cols-[1fr_7rem_auto] gap-2">
              <Input placeholder="What for?" value={e.description} onChange={(ev) => setD((x) => ({ ...x, expenses: x.expenses.map((y, j) => (j === i ? { ...y, description: ev.target.value } : y)) }))} />
              <NumberInput placeholder="Amount" value={e.amount} onChange={(ev) => setD((x) => ({ ...x, expenses: x.expenses.map((y, j) => (j === i ? { ...y, amount: ev.target.value } : y)) }))} />
              <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => setD((x) => ({ ...x, expenses: x.expenses.filter((_, j) => j !== i) }))}><Trash2 /></Button>
              <Select className="col-span-2" value={e.category} onChange={(ev) => setD((x) => ({ ...x, expenses: x.expenses.map((y, j) => (j === i ? { ...y, category: ev.target.value as ExpenseCategory } : y)) }))}>
                {(Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).map((c) => <option key={c} value={c}>{EXPENSE_CATEGORY[c]}</option>)}
              </Select>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={() => setD((x) => ({ ...x, expenses: [...x.expenses, { category: "transport", description: "", amount: "" }] }))}><Plus /> Add expense</Button>
          <p className="text-xs text-muted">The owner must approve each expense before it is deducted.</p>
        </CardContent>
      </Card>

      <label className="flex flex-col gap-1 text-sm font-medium">Note to the owner<Textarea value={d.note} onChange={set("note")} /></label>

      <Card className="border-primary-200 bg-primary-50">
        <CardContent className="tabular grid gap-1 pt-4 text-sm sm:pt-4">
          <Row k="Total sales" v={money(revenue)} />
          {openingFloat ? <Row k="+ Opening float" v={money(openingFloat)} /> : null}
          {ownerDirect ? <Row k="− Already received by owner" v={money(ownerDirect)} /> : null}
          {n(d.direct_to_owner) ? <Row k="− Paid directly to owner" v={money(n(d.direct_to_owner))} /> : null}
          {credit ? <Row k="− Credit sales" v={money(credit)} /> : null}
          {expenses ? <Row k="− Expenses (if approved)" v={money(expenses)} /> : null}
          {n(d.float_retained) ? <Row k="− Float kept" v={money(n(d.float_retained))} /> : null}
          {n(d.momo_received) ? <Row k="− MoMo received (reconciled separately)" v={money(n(d.momo_received))} /> : null}
          <div className="my-1 border-t border-primary-200" />
          <Row k="Expected cash handover" v={money(expectedCash)} bold />
          <Row k="You are handing over (cash + bank)" v={money(n(d.cash) + n(d.bank))} />
          <Row k="Cash difference" v={signedMoney(cashDiff)} bold tone={cashDiff < 0 ? "text-red-600" : cashDiff > 0 ? "text-amber-700" : "text-emerald-700"} />
          {n(d.momo_received) || n(d.momo_transferred) ? (
            <Row k="MoMo difference" v={signedMoney(momoDiff)} bold tone={momoDiff < 0 ? "text-red-600" : momoDiff > 0 ? "text-amber-700" : "text-emerald-700"} />
          ) : null}
        </CardContent>
      </Card>

      <SubmitButton size="xl" pendingText="Submitting…">Submit payment</SubmitButton>
      <p className="text-center text-xs text-muted">Your entries are saved on this phone until you submit. The owner must confirm what they receive.</p>
    </ActionForm>
  );
}

function Row({ k, v, bold, tone }: { k: string; v: string; bold?: boolean; tone?: string }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""} ${tone ?? ""}`}>
      <span className={bold ? "" : "text-slate-600"}>{k}</span><span>{v}</span>
    </div>
  );
}
