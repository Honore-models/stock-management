"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { recordPurchase, storeAdjustment } from "@/app/actions/owner";
import { ADJUSTMENT_TYPE } from "@/lib/labels";
import type { Product } from "@/lib/types";

function ProductSelect({ products }: { products: Product[] }) {
  return (
    <Select name="product_id" required defaultValue="">
      <option value="" disabled>Choose product…</option>
      <optgroup label="Bar">
        {products.filter((p) => p.department_id === 1).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </optgroup>
      <optgroup label="Butchery">
        {products.filter((p) => p.department_id === 2).map((p) => <option key={p.id} value={p.id}>{p.name} (kg)</option>)}
      </optgroup>
    </Select>
  );
}

export function PurchaseForm({ products, today }: { products: Product[]; today: string }) {
  return (
    <ActionForm action={recordPurchase} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <Field label="Product"><ProductSelect products={products} /></Field>
      <Field label="Purchase date"><Input type="date" name="purchase_date" defaultValue={today} required /></Field>
      <Field label="Quantity" hint="Bottles/units, or kg with decimals (e.g. 12.40)"><NumberInput name="quantity" decimals required /></Field>
      <Field label="Cost per unit / kg (RWF)"><NumberInput name="unit_cost" decimals required /></Field>
      <Field label="Supplier"><Input name="supplier" /></Field>
      <Field label="Batch / invoice ref"><Input name="batch_ref" /></Field>
      <Field label="Notes" className="sm:col-span-2"><Input name="notes" /></Field>
      <div className="sm:col-span-2"><SubmitButton>Record purchase</SubmitButton></div>
    </ActionForm>
  );
}

const STORE_TYPES = ["spoilage", "damage", "breakage", "waste", "missing", "giveaway", "personal_consumption", "other"] as const;

export function StoreAdjustmentForm({ products }: { products: Product[] }) {
  return (
    <ActionForm action={storeAdjustment} resetOnSuccess className="grid gap-3 sm:grid-cols-2" confirm="Remove this stock from the store as a loss?">
      <Field label="Product"><ProductSelect products={products} /></Field>
      <Field label="Type">
        <Select name="adjustment_type" defaultValue="spoilage">
          {STORE_TYPES.map((t) => <option key={t} value={t}>{ADJUSTMENT_TYPE[t]}</option>)}
        </Select>
      </Field>
      <Field label="Quantity"><NumberInput name="quantity" decimals required /></Field>
      <Field label="Reason"><Input name="reason" required /></Field>
      <div className="sm:col-span-2"><SubmitButton variant="destructive">Record loss</SubmitButton></div>
    </ActionForm>
  );
}
