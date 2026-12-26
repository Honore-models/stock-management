"use client";

import * as React from "react";
import { NumberInput } from "@/components/ui/input";
import { money, num, qty } from "@/lib/format";

export interface PickerProduct {
  id: string;
  name: string;
  unit: string;
  selling_price: number;
  stock_qty: number;
  department_id: number;
}

/** Product list with quantity inputs; writes the chosen items as JSON into a hidden "items" field. */
export function StockPicker({ products, name = "items" }: { products: PickerProduct[]; name?: string }) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const parsed = products
    .map((p) => ({ p, q: num((values[p.id] ?? "").replace(",", ".")) }))
    .filter((x) => x.q > 0);
  const items = parsed.map((x) => ({ product_id: x.p.id, quantity: x.q }));
  const total = parsed.reduce((a, x) => a + x.q * num(x.p.selling_price), 0);
  const over = parsed.filter((x) => x.q > num(x.p.stock_qty));

  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      {products.length === 0 ? <p className="text-sm text-muted">No active products with stock in this department.</p> : null}
      <ul className="divide-y divide-border rounded-lg border border-border bg-white">
        {products.map((p) => {
          const w = p.department_id === 2;
          const q = num((values[p.id] ?? "").replace(",", "."));
          return (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-muted">
                  {money(p.selling_price)} / {w ? "kg" : p.unit} · in store {qty(p.stock_qty, p.unit, w)}
                </p>
              </div>
              {q > 0 ? <span className="tabular hidden text-sm text-muted sm:block">{money(q * num(p.selling_price), false)}</span> : null}
              <NumberInput
                decimals={w}
                aria-label={`Quantity of ${p.name}`}
                placeholder="0"
                className={`w-24 ${q > num(p.stock_qty) ? "border-red-400 ring-red-200" : ""}`}
                value={values[p.id] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [p.id]: e.target.value }))}
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-50 px-3 py-2 text-sm">
        <span>{items.length} product(s) selected</span>
        <span className="font-semibold text-primary-900">Potential sales value: {money(total)}</span>
      </div>
      {over.length ? (
        <p className="mt-2 text-sm text-red-600">More than the store holds: {over.map((x) => x.p.name).join(", ")}</p>
      ) : null}
    </div>
  );
}
