import { z } from "zod";

const decimal = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/,/g, ""))
    .refine((v) => v !== "" && !Number.isNaN(Number(v)), `${label} must be a number`)
    .transform(Number)
    .refine((v) => v >= 0, `${label} cannot be negative`);

export const money = (label: string) => decimal(label);
export const quantity = (label: string) => decimal(label);
export const optionalMoney = (label: string) =>
  z.string().optional().transform((v) => (v ?? "").trim().replace(/,/g, "")).pipe(
    z.string().refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= 0), `${label} must be zero or more`),
  ).transform((v) => (v === "" ? 0 : Number(v)));

export const uuid = z.string().uuid("Invalid selection");
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");
export const text = (label: string, max = 500) => z.string().trim().min(1, `${label} is required`).max(max);
export const optionalText = (max = 500) =>
  z.string().optional().transform((v) => (v ?? "").trim()).pipe(z.string().max(max));

export const productSchema = z.object({
  department_id: z.coerce.number().int().min(1).max(2),
  name: text("Name", 80),
  category: text("Category", 60),
  unit: text("Unit", 20),
  selling_price: money("Selling price"),
  low_stock_threshold: quantity("Low-stock level"),
  active: z.string().optional().transform((v) => v === "on" || v === "true"),
});

export const purchaseSchema = z.object({
  product_id: uuid,
  quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
  unit_cost: money("Cost"),
  supplier: optionalText(120),
  batch_ref: optionalText(60),
  purchase_date: isoDate,
  notes: optionalText(300),
});

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, "Username: 3–30 letters, numbers, dots or dashes");

export const passwordSchema = z.string().min(6, "Password must be at least 6 characters").max(72);
