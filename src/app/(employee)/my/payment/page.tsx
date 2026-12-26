import type { Metadata } from "next";
import Link from "next/link";
import { requireEmployee } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMyActiveSessionId, getSessionDetail, reconciliation } from "@/lib/queries";
import { money, num } from "@/lib/format";
import { PAYMENT_KIND } from "@/lib/labels";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LineStatusBadge, PaymentStatusBadge } from "@/components/status-badge";
import { NoSession, StepHeader } from "@/components/employee/no-session";
import { PaymentForm } from "@/components/employee/payment-form";

export const metadata: Metadata = { title: "Submit payment" };

export default async function PaymentPage() {
  const me = await requireEmployee();
  const id = await getMyActiveSessionId(me.id);
  if (!id) return <><StepHeader title="Submit payment" /><NoSession /></>;
  const d = (await getSessionDetail(id))!;
  const s = d.session;

  if (s.status === "open") {
    return (
      <>
        <StepHeader title="Submit payment">First submit your closing stock so your sales can be calculated.</StepHeader>
        <Link href="/my/closing" className={buttonVariants({ size: "xl" })}>Go to closing stock</Link>
      </>
    );
  }

  const supabase = await createClient();
  const { data: settings } = await supabase.from("business_settings").select("allow_credit_sales").maybeSingle();
  const rec = reconciliation(d);
  const confirmedAny = d.payments.some((p) => p.status !== "submitted" && p.kind !== "direct_to_owner");
  const submitted = d.payments.filter((p) => p.status === "submitted");
  const line = (k: string) => submitted.find((p) => p.kind === k);
  const ownerDirect = d.payments.filter((p) => p.kind === "direct_to_owner" && p.status === "confirmed").reduce((a, p) => a + num(p.confirmed_amount), 0);
  const str = (v: number | null | undefined) => (v ? String(num(v)) : "");

  return (
    <>
      <StepHeader title="Submit payment">Hand over the money from today&apos;s sales: {money(s.revenue)}.</StepHeader>
      <div className="mb-4 flex items-center gap-2 text-sm">Status: <PaymentStatusBadge status={s.payment_status} /></div>

      {d.payments.length ? (
        <Card className="mb-4">
          <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
            {d.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>{PAYMENT_KIND[p.kind]} · <strong className="tabular">{money(p.status === "confirmed" ? p.confirmed_amount : p.amount)}</strong></span>
                <LineStatusBadge status={p.status} />
              </div>
            ))}
            <div className="flex justify-between px-4 py-2.5 text-sm font-semibold"><span>Expected handover</span><span className="tabular">{money(rec.expectedTotal)}</span></div>
          </CardContent>
        </Card>
      ) : null}

      {confirmedAny ? (
        <p className="rounded-lg bg-slate-100 p-3 text-sm">The owner has already reviewed your payment. Speak to the owner if something needs to change.</p>
      ) : (
        <PaymentForm
          sessionId={id}
          revenue={num(s.revenue)}
          openingFloat={num(s.opening_float)}
          ownerDirect={ownerDirect}
          allowCredit={settings?.allow_credit_sales ?? true}
          initial={{
            cash: str(line("cash_handover")?.amount),
            bank: str(line("bank_transfer")?.amount),
            momo_transferred: str(line("momo_transfer")?.amount),
            direct_to_owner: str(line("direct_to_owner")?.amount),
            momo_received: str(s.momo_received),
            float_retained: str(s.float_retained),
            reference: line("momo_transfer")?.reference ?? "",
            note: "",
            credit: d.credit.filter((c) => c.status === "pending").map((c) => ({ customer_name: c.customer_name, customer_phone: c.customer_phone ?? "", amount: String(num(c.amount)) })),
            expenses: d.expenses.filter((e) => e.status === "pending").map((e) => ({ category: e.category, description: e.description, amount: String(num(e.amount)) })),
          }}
        />
      )}
    </>
  );
}
