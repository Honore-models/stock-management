"use client";

import * as React from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input, NumberInput } from "@/components/ui/input";
import { closeSession } from "@/app/actions/owner";
import { num, qty } from "@/lib/format";

export function CloseSessionForm({
  sessionId,
  items,
  isWeight,
  blockers,
}: {
  sessionId: string;
  items: { product_id: string; name: string; unit: string; remaining: number }[];
  isWeight: boolean;
  blockers: string[];
}) {
  const [spoiled, setSpoiled] = React.useState<Record<string, string>>({});
  const payload = items
    .map((i) => ({ product_id: i.product_id, spoiled_qty: num((spoiled[i.product_id] ?? "").replace(",", ".")) }))
    .filter((x) => x.spoiled_qty > 0);
  const withStock = items.filter((i) => i.remaining > 0);

  return (
    <ActionForm
      action={closeSession}
      confirm="Close this session? Verified stock will be carried forward and the record will be locked."
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="spoiled" value={JSON.stringify(payload)} />
      {withStock.length ? (
        <div>
          <p className="text-sm font-medium text-slate-700">Is all remaining stock still fit for sale?</p>
          <p className="mb-2 text-xs text-muted">
            Enter any quantity that is spoiled or discarded — it is recorded as waste and not carried forward.
          </p>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {withStock.map((i) => (
              <li key={i.product_id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1 text-sm">
                  {i.name} <span className="text-muted">· remaining {qty(i.remaining, i.unit, isWeight)}</span>
                </span>
                <NumberInput
                  decimals={isWeight}
                  placeholder="0"
                  aria-label={`Spoiled ${i.name}`}
                  className="w-24"
                  value={spoiled[i.product_id] ?? ""}
                  onChange={(e) => setSpoiled((s) => ({ ...s, [i.product_id]: e.target.value }))}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Field label="Closing note (optional)"><Input name="note" /></Field>
      {blockers.length ? (
        <ul className="list-inside list-disc rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {blockers.map((b) => <li key={b}>{b}</li>)}
        </ul>
      ) : null}
      <div>
        <SubmitButton variant="success" size="lg" disabled={blockers.length > 0} pendingText="Closing…">
          Close session and carry stock forward
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
