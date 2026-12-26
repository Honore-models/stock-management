"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { saveProduct } from "@/app/actions/owner";
import type { Product } from "@/lib/types";

export function ProductForm({ product, defaultDept = 1 }: { product?: Product; defaultDept?: number }) {
  const dept = product?.department_id ?? defaultDept;
  return (
    <ActionForm action={saveProduct} resetOnSuccess={!product} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {product ? <input type="hidden" name="id" value={product.id} /> : null}
      {product ? (
        <input type="hidden" name="department_id" value={product.department_id} />
      ) : (
        <Field label="Department">
          <Select name="department_id" defaultValue={String(dept)}>
            <option value="1">Bar (units)</option>
            <option value="2">Butchery (kg)</option>
          </Select>
        </Field>
      )}
      <Field label="Product name">
        <Input name="name" required defaultValue={product?.name} placeholder="e.g. Primus 72cl or Beef steak" />
      </Field>
      <Field label="Category">
        <Input name="category" required defaultValue={product?.category ?? (dept === 2 ? "Meat" : "Beer")} />
      </Field>
      <Field label="Unit" hint="bottle, can, crate… Butchery uses kg.">
        <Input name="unit" required defaultValue={product?.unit ?? (dept === 2 ? "kg" : "bottle")} />
      </Field>
      <Field label="Selling price (RWF)" hint={dept === 2 ? "Per kilogram" : "Per unit"}>
        <NumberInput name="selling_price" required defaultValue={product ? String(product.selling_price) : ""} />
      </Field>
      <Field label="Low-stock level">
        <NumberInput name="low_stock_threshold" decimals defaultValue={product ? String(product.low_stock_threshold) : "0"} />
      </Field>
      {product ? <input type="hidden" name="active" value={product.active ? "true" : "false"} /> : null}
      <div className="flex items-end sm:col-span-2 lg:col-span-3">
        <SubmitButton>{product ? "Save changes" : "Add product"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
