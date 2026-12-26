import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { requireEmployee } from "@/lib/auth";
import { availableQty, getMyActiveSessionId, getSessionDetail, heldQty } from "@/lib/queries";
import { formatDate, money, num, qty } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import { NoSession, StepHeader } from "@/components/employee/no-session";
import { confirmReceipt } from "@/app/actions/employee";

export const metadata: Metadata = { title: "My day" };

export default async function MyDayPage() {
  const me = await requireEmployee();
  const id = await getMyActiveSessionId(me.id);
  if (!id) return <><StepHeader title="My daily session" /><NoSession /></>;
  const d = (await getSessionDetail(id))!;
  const s = d.session;
  const w = s.department_id === 2;
  const potential = d.items.reduce((a, i) => a + availableQty(i) * num(i.unit_price), 0);

  return (
    <>
      <StepHeader title="My daily session">{formatDate(s.business_date)}</StepHeader>
      <div className="mb-4 flex flex-wrap gap-2"><SessionStatusBadge status={s.status} /><PaymentStatusBadge status={s.payment_status} /></div>

      {s.status === "open" && !s.received_confirmed_at ? (
        <Card className="mb-4 border-primary-200 bg-primary-50">
          <CardContent className="pt-4 sm:pt-4">
            <p className="font-semibold text-primary-900">Check the stock you received</p>
            <p className="mb-3 text-sm text-primary-800">Count everything below. If it matches, confirm. If not, tell the owner before you start.</p>
            <ActionForm action={confirmReceipt}>
              <input type="hidden" name="session_id" value={s.id} />
              <SubmitButton size="xl" pendingText="Confirming…">I received this stock</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : s.received_confirmed_at ? (
        <p className="mb-4 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="size-4" /> You confirmed the stock you received.</p>
      ) : null}

      <Card className="mb-4">
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {d.items.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-semibold">{i.product.name}</p>
                <p className="text-sm text-muted">{money(i.unit_price)} per {w ? "kg" : i.product.unit}</p>
                {num(i.added_qty) > 0 ? <p className="text-xs text-primary-700">+{qty(i.added_qty, i.product.unit, w)} added today</p> : null}
              </div>
              <div className="text-right">
                <p className="tabular text-lg font-bold">{qty(availableQty(i), i.product.unit, w)}</p>
                {s.status === "open" ? <p className="text-xs text-muted">with you now ≈ {qty(heldQty(i), null, w)}</p> : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
      <p className="mb-6 rounded-lg bg-slate-100 px-3 py-2 text-sm">Value of stock given at selling price: <strong>{money(potential)}</strong>{num(s.opening_float) ? <> · cash float {money(s.opening_float)}</> : null}</p>

      {s.status === "open" ? (
        <div className="grid grid-cols-2 gap-3">
          <Link href="/my/sales" className={buttonVariants({ variant: "outline", size: "lg" })}>Record a sale</Link>
          <Link href="/my/waste" className={buttonVariants({ variant: "outline", size: "lg" })}>Report waste</Link>
          <Link href="/my/closing" className={buttonVariants({ size: "lg", className: "col-span-2" })}>End of day: closing stock</Link>
        </div>
      ) : (
        <Link href="/my/payment" className={buttonVariants({ size: "xl" })}>Submit payment</Link>
      )}
    </>
  );
}
