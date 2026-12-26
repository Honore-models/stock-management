import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireEmployee } from "@/lib/auth";
import { availableQty, getSessionDetail, reconciliation } from "@/lib/queries";
import { formatDate, formatDateTime, money, num, qty, signedMoney } from "@/lib/format";
import { ADJUSTMENT_TYPE, PAYMENT_KIND } from "@/lib/labels";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ApprovalBadge, LineStatusBadge, PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import { requestCorrection } from "@/app/actions/employee";

export const metadata: Metadata = { title: "Day details" };

export default async function HistoryDetail(props: PageProps<"/my/history/[id]">) {
  const me = await requireEmployee();
  const { id } = await props.params;
  const d = await getSessionDetail(id);
  if (!d || d.session.employee_id !== me.id) notFound();
  const s = d.session;
  const w = s.department_id === 2;
  const rec = reconciliation(d);

  return (
    <>
      <Link href="/my/history" className="mb-3 inline-flex items-center gap-1 text-sm text-primary-700"><ArrowLeft className="size-4" /> History</Link>
      <h1 className="text-xl font-bold text-primary-900">{formatDate(s.business_date)}</h1>
      <div className="mb-4 mt-1 flex gap-2"><SessionStatusBadge status={s.status} /><PaymentStatusBadge status={s.payment_status} /></div>

      <Card className="mb-4">
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {d.items.map((i) => (
            <div key={i.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between font-semibold"><span>{i.product.name}</span><span className="tabular">{i.sold_qty === null ? "—" : money(num(i.sold_qty) * num(i.unit_price))}</span></div>
              <p className="tabular text-xs text-muted">
                Given {qty(availableQty(i), i.product.unit, w)} · removed {qty(i.removed_qty, null, w)} · remaining {i.remaining_qty === null ? "—" : qty(i.remaining_qty, null, w)} · sold {i.sold_qty === null ? "—" : qty(i.sold_qty, null, w)}
              </p>
              {num(i.discrepancy_qty) !== 0 ? <p className="text-xs font-semibold text-red-600">Difference: {qty(i.discrepancy_qty, i.product.unit, w)}</p> : null}
            </div>
          ))}
          <div className="flex justify-between px-4 py-3 font-bold"><span>Total sales</span><span className="tabular">{money(s.revenue)}</span></div>
        </CardContent>
      </Card>

      {s.status !== "open" ? (
        <Card className="mb-4">
          <CardContent className="tabular grid gap-1 pt-4 text-sm sm:pt-4">
            <div className="flex justify-between font-semibold"><span>Expected handover</span><span>{money(rec.expectedTotal)}</span></div>
            {d.payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="text-slate-600">{PAYMENT_KIND[p.kind]} {money(p.status === "confirmed" ? p.confirmed_amount : p.amount)}</span>
                <LineStatusBadge status={p.status} />
              </div>
            ))}
            <div className={`flex justify-between font-semibold ${rec.totalDifference < 0 ? "text-red-600" : ""}`}><span>Difference (confirmed)</span><span>{signedMoney(rec.totalDifference)}</span></div>
          </CardContent>
        </Card>
      ) : null}

      {d.adjustments.length ? (
        <Card className="mb-4">
          <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
            {d.adjustments.map((a) => (
              <div key={a.id} className="flex justify-between px-4 py-2.5 text-sm">
                <span>{a.product.name} · {ADJUSTMENT_TYPE[a.adjustment_type]} · {qty(a.quantity, a.product.unit, w)}</span>
                <ApprovalBadge status={a.status} />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {s.status === "closed" ? (
        <Card>
          <CardContent className="pt-4 sm:pt-4">
            <p className="font-semibold">Something wrong?</p>
            <p className="mb-2 text-sm text-muted">Closed days cannot be changed directly. Ask the owner for a correction.</p>
            {d.corrections.map((c) => (
              <p key={c.id} className="mb-1 text-xs text-muted">{formatDateTime(c.created_at)} · {c.status}: “{c.description}”</p>
            ))}
            <ActionForm action={requestCorrection} resetOnSuccess className="mt-2 flex flex-col gap-2">
              <input type="hidden" name="session_id" value={s.id} />
              <Textarea name="description" required placeholder="Explain what should be corrected" />
              <SubmitButton variant="outline">Send request</SubmitButton>
            </ActionForm>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
