import type { Metadata } from "next";
import Link from "next/link";
import { requireEmployee } from "@/lib/auth";
import { availableQty, getMyActiveSessionId, getSessionDetail } from "@/lib/queries";
import { money, num, qty } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NoSession, StepHeader } from "@/components/employee/no-session";
import { ClosingForm } from "@/components/employee/closing-form";

export const metadata: Metadata = { title: "Closing stock" };

export default async function ClosingPage() {
  const me = await requireEmployee();
  const id = await getMyActiveSessionId(me.id);
  if (!id) return <><StepHeader title="Closing stock" /><NoSession /></>;
  const d = (await getSessionDetail(id))!;
  const w = d.session.department_id === 2;

  if (d.session.status !== "open") {
    return (
      <>
        <StepHeader title="Closing stock submitted">The owner is reviewing it.</StepHeader>
        <Card className="mb-4">
          <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
            {d.items.map((i) => (
              <div key={i.id} className="flex justify-between px-4 py-3 text-sm">
                <span><strong>{i.product.name}</strong><br /><span className="text-muted">remaining {qty(i.remaining_qty, i.product.unit, w)} · sold {qty(i.sold_qty, null, w)}</span></span>
                <span className="tabular font-semibold">{money(num(i.sold_qty) * num(i.unit_price))}</span>
              </div>
            ))}
            <div className="flex justify-between px-4 py-3 font-bold"><span>Total sales</span><span className="tabular">{money(d.session.revenue)}</span></div>
          </CardContent>
        </Card>
        <Link href="/my/payment" className={buttonVariants({ size: "xl" })}>Go to payment</Link>
      </>
    );
  }

  return (
    <>
      <StepHeader title="End of day: closing stock">
        {w ? "Weigh the meat that is left and enter the kilograms sold." : "Count the drinks that are left. Sales are calculated from your count."}
      </StepHeader>
      <ClosingForm
        sessionId={id}
        isWeight={w}
        pendingReports={d.adjustments.filter((a) => a.status === "pending").length}
        items={d.items.map((i) => ({
          product_id: i.product_id, name: i.product.name, unit: i.product.unit, price: num(i.unit_price),
          given: availableQty(i), removed: num(i.removed_qty), recorded: num(i.recorded_sales_qty),
        }))}
      />
    </>
  );
}
