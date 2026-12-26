import type { Metadata } from "next";
import { requireEmployee } from "@/lib/auth";
import { getMyActiveSessionId, getSessionDetail } from "@/lib/queries";
import { formatDateTime, qty } from "@/lib/format";
import { ADJUSTMENT_TYPE, BAR_ADJUSTMENTS, BUTCHERY_ADJUSTMENTS } from "@/lib/labels";
import { Card, CardContent } from "@/components/ui/card";
import { Field, NumberInput, Select, Textarea } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ApprovalBadge } from "@/components/status-badge";
import { NoSession, StepHeader } from "@/components/employee/no-session";
import { reportAdjustment } from "@/app/actions/employee";

export const metadata: Metadata = { title: "Report waste" };

export default async function WastePage() {
  const me = await requireEmployee();
  const id = await getMyActiveSessionId(me.id);
  if (!id) return <><StepHeader title="Report waste or damage" /><NoSession /></>;
  const d = (await getSessionDetail(id))!;
  const w = d.session.department_id === 2;
  const types = w ? BUTCHERY_ADJUSTMENTS : BAR_ADJUSTMENTS;

  return (
    <>
      <StepHeader title={w ? "Report waste, trimming or spoilage" : "Report broken, damaged or missing drinks"}>
        The owner reviews every report. Approved items are removed from what you must account for.
      </StepHeader>
      <Card className="mb-4">
        <CardContent className="pt-4 sm:pt-4">
          <ActionForm action={reportAdjustment} resetOnSuccess className="flex flex-col gap-3">
            <input type="hidden" name="session_id" value={id} />
            <Field label="Product">
              <Select name="product_id" className="h-12">{d.items.map((i) => <option key={i.id} value={i.product_id}>{i.product.name}</option>)}</Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="What happened">
                <Select name="adjustment_type" className="h-12">{types.map((t) => <option key={t} value={t}>{ADJUSTMENT_TYPE[t]}</option>)}</Select>
              </Field>
              <Field label={w ? "Kilograms" : "Quantity"}><NumberInput name="quantity" decimals={w} required className="h-12 text-lg" /></Field>
            </div>
            <Field label="Explain"><Textarea name="reason" required placeholder="e.g. bottle dropped while serving" /></Field>
            <SubmitButton size="xl">Send report</SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>
      <h2 className="mb-2 font-semibold">My reports today</h2>
      <Card>
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {d.adjustments.length === 0 ? <p className="p-4 text-sm text-muted">Nothing reported.</p> : null}
          {d.adjustments.map((a) => (
            <div key={a.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="font-medium">{a.product.name} · {ADJUSTMENT_TYPE[a.adjustment_type]} · {qty(a.quantity, a.product.unit, w)}</span>
                <ApprovalBadge status={a.status} />
              </div>
              <p className="text-xs text-muted">{formatDateTime(a.created_at)} · “{a.reason}”</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
