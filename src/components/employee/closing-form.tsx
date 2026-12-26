"use client";

import * as React from "react";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { NumberInput, Textarea } from "@/components/ui/input";
import { money, qty } from "@/lib/format";
import { submitClosing } from "@/app/actions/employee";
import { parseNum, useDraft } from "./use-draft";

export interface ClosingItem {
  product_id: string;
  name: string;
  unit: string;
  price: number;
  given: number;
  removed: number;
  recorded: number;
}

export function ClosingForm({ sessionId, isWeight, items, pendingReports }: { sessionId: string; isWeight: boolean; items: ClosingItem[]; pendingReports: number }) {
  const [draft, setDraft, clearDraft] = useDraft<{ remaining: Record<string, string>; sold: Record<string, string>; notes: string }>(
    `closing:${sessionId}`,
    { remaining: {}, sold: {}, notes: "" },
  );
  const [reviewing, setReviewing] = React.useState(false);

  const rows = items.map((i) => {
    const remaining = parseNum(draft.remaining[i.product_id]);
    const soldInput = isWeight ? parseNum(draft.sold[i.product_id]) : null;
    const inferred = remaining === null || Number.isNaN(remaining) ? null : round(i.given - i.removed - remaining);
    const declared = isWeight ? soldInput : i.recorded > 0 ? i.recorded : inferred;
    const sold = declared === null || Number.isNaN(declared as number) ? null : declared;
    const diff = inferred === null || sold === null ? 0 : round(inferred - sold);
    const invalid = remaining === null || Number.isNaN(remaining) || (isWeight && (soldInput === null || Number.isNaN(soldInput)));
    return { ...i, remaining, sold, inferred, diff, invalid, soldInput };
  });
  const complete = rows.every((r) => !r.invalid);
  const totalRevenue = rows.reduce((a, r) => a + (r.sold ?? 0) * r.price, 0);
  const totalSold = rows.reduce((a, r) => a + (r.sold ?? 0), 0);
  const mismatches = rows.filter((r) => r.diff !== 0);
  const needsNote = mismatches.length > 0 && draft.notes.trim().length < 3;

  const payload = rows.map((r) => ({
    product_id: r.product_id,
    remaining_qty: r.remaining ?? 0,
    declared_sold_qty: isWeight ? r.soldInput : null,
  }));

  if (reviewing) {
    return (
      <div>
        <button onClick={() => setReviewing(false)} className="mb-3 flex items-center gap-1 text-sm text-primary-700">
          <ArrowLeft className="size-4" /> Back to edit
        </button>
        <Card className="mb-4">
          <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
            <p className="px-4 py-3 text-sm font-semibold">Check before you submit</p>
            {rows.map((r) => (
              <div key={r.product_id} className="px-4 py-2.5 text-sm">
                <div className="flex justify-between font-medium"><span>{r.name}</span><span className="tabular">{money((r.sold ?? 0) * r.price)}</span></div>
                <p className="tabular text-xs text-muted">
                  Given {qty(r.given, null, isWeight)} · removed {qty(r.removed, null, isWeight)} · remaining {qty(r.remaining, null, isWeight)} · <strong className="text-ink">sold {qty(r.sold, null, isWeight)}</strong>
                </p>
                {r.diff !== 0 ? <p className="text-xs font-semibold text-red-600">{r.diff > 0 ? "Missing" : "Extra"} {qty(Math.abs(r.diff), r.unit, isWeight)}</p> : null}
              </div>
            ))}
            <div className="flex justify-between px-4 py-3 font-bold"><span>Total sales</span><span className="tabular">{money(totalRevenue)}</span></div>
          </CardContent>
        </Card>
        <ActionForm action={submitClosing} onSuccess={() => clearDraft()} confirm="Submit your closing stock? You cannot change it afterwards.">
          <input type="hidden" name="session_id" value={sessionId} />
          <input type="hidden" name="items" value={JSON.stringify(payload)} />
          <input type="hidden" name="notes" value={draft.notes} />
          <SubmitButton size="xl" variant="success" pendingText="Submitting…">Confirm and submit closing</SubmitButton>
        </ActionForm>
      </div>
    );
  }

  return (
    <div>
      {pendingReports > 0 ? (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {pendingReports} waste/damage report(s) are still waiting for the owner. Until approved, they are not deducted below.
        </p>
      ) : null}
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <Card key={r.product_id} className={r.diff !== 0 ? "border-red-300" : ""}>
            <CardContent className="pt-4 sm:pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-base font-semibold">{r.name}</p>
                <p className="text-sm text-muted">{money(r.price)}/{isWeight ? "kg" : r.unit}</p>
              </div>
              <p className="tabular mt-0.5 text-sm text-muted">
                Given {qty(r.given, r.unit, isWeight)}
                {r.removed ? ` · removed ${qty(r.removed, null, isWeight)}` : ""}
                {r.recorded ? ` · sales recorded ${qty(r.recorded, null, isWeight)}` : ""}
              </p>
              <div className={`mt-3 grid gap-3 ${isWeight ? "grid-cols-2" : "grid-cols-1"}`}>
                {isWeight ? (
                  <label className="flex flex-col gap-1 text-sm font-medium">
                    Kg sold
                    <NumberInput
                      decimals
                      className="h-14 text-xl"
                      value={draft.sold[r.product_id] ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, sold: { ...d.sold, [r.product_id]: e.target.value } }))}
                      placeholder="0.00"
                    />
                  </label>
                ) : null}
                <label className="flex flex-col gap-1 text-sm font-medium">
                  {isWeight ? "Kg remaining" : `${r.unit[0]?.toUpperCase()}${r.unit.slice(1)}s remaining`}
                  <NumberInput
                    decimals={isWeight}
                    className="h-14 text-xl"
                    value={draft.remaining[r.product_id] ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, remaining: { ...d.remaining, [r.product_id]: e.target.value } }))}
                    placeholder={isWeight ? "0.00" : "0"}
                  />
                </label>
              </div>
              {r.sold !== null && !r.invalid ? (
                <p className="tabular mt-2 text-sm">
                  Sold <strong>{qty(r.sold, r.unit, isWeight)}</strong> = <strong>{money(r.sold * r.price)}</strong>
                </p>
              ) : null}
              {r.diff !== 0 && !r.invalid ? (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-red-50 px-2 py-1.5 text-sm text-red-700">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  {r.diff > 0 ? `${qty(r.diff, r.unit, isWeight)} is missing` : `${qty(-r.diff, r.unit, isWeight)} more than you were given`} — check your count or explain below.
                </p>
              ) : null}
              {r.remaining !== null && Number.isNaN(r.remaining) ? <p className="mt-1 text-sm text-red-600">Enter a valid number.</p> : null}
            </CardContent>
          </Card>
        ))}
      </div>

      <label className="mt-4 flex flex-col gap-1 text-sm font-medium">
        Notes {mismatches.length ? <span className="font-normal text-red-600">(required: explain the difference)</span> : "(optional)"}
        <Textarea value={draft.notes} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} />
      </label>

      <div className="sticky bottom-20 mt-4 rounded-xl bg-primary-900 p-4 text-white shadow-lg">
        <div className="mb-3 flex justify-between text-sm">
          <span>{qty(totalSold, isWeight ? "kg" : "units", isWeight)} sold</span>
          <span className="tabular text-lg font-bold">{money(totalRevenue)}</span>
        </div>
        <Button size="xl" variant="secondary" disabled={!complete || needsNote} onClick={() => setReviewing(true)}>
          {complete ? (needsNote ? "Add a note to continue" : "Review closing") : "Fill in every product"}
        </Button>
        <p className="mt-2 text-center text-xs text-primary-200">Your entries are saved on this phone until you submit.</p>
      </div>
    </div>
  );
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}
