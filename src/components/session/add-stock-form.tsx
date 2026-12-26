"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { StockPicker, type PickerProduct } from "@/components/forms/stock-picker";
import { assignStock } from "@/app/actions/owner";

export function AddStockForm({ sessionId, products }: { sessionId: string; products: PickerProduct[] }) {
  return (
    <ActionForm action={assignStock} resetOnSuccess className="flex flex-col gap-3">
      <input type="hidden" name="session_id" value={sessionId} />
      <StockPicker key={products.map((p) => p.stock_qty).join()} products={products} />
      <div><SubmitButton>Assign additional stock</SubmitButton></div>
    </ActionForm>
  );
}
