"use server";

import { z } from "zod";
import { assertOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { jsonField, rpc, run } from "@/lib/action";
import {
  isoDate, money, optionalMoney, optionalText, productSchema, purchaseSchema, quantity, text, uuid,
} from "@/lib/schemas";
import type { ActionResult } from "@/lib/types";

const f = (fd: FormData) => Object.fromEntries(fd) as Record<string, string>;

// ----------------------------------------------------------------- products
export async function saveProduct(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const id = String(fd.get("id") ?? "");
    const input = productSchema.parse(f(fd));
    if (input.department_id === 1 && !Number.isInteger(input.low_stock_threshold)) {
      throw new Error("Bar low-stock level must be a whole number");
    }
    const supabase = await createClient();
    if (id) {
      const { department_id: _d, ...rest } = input;
      void _d;
      const { error } = await supabase.from("products").update(rest).eq("id", id);
      if (error) throw error;
      return `${input.name} updated.`;
    }
    const { error } = await supabase.from("products").insert({ ...input, active: true });
    if (error) throw error;
    return `${input.name} added. Record a purchase to add stock and cost.`;
  });
}

export async function toggleProduct(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const id = uuid.parse(fd.get("id"));
    const active = fd.get("active") === "true";
    const supabase = await createClient();
    const { error } = await supabase.from("products").update({ active }).eq("id", id);
    if (error) throw error;
    return active ? "Product activated." : "Product deactivated.";
  });
}

// ---------------------------------------------------------------- inventory
export async function recordPurchase(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = purchaseSchema.parse(f(fd));
    await rpc("record_purchase", {
      p_product: i.product_id, p_quantity: i.quantity, p_unit_cost: i.unit_cost,
      p_supplier: i.supplier || null, p_batch_ref: i.batch_ref || null,
      p_purchase_date: i.purchase_date, p_notes: i.notes || null,
    });
    return "Purchase recorded and stock updated.";
  });
}

export async function storeAdjustment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      product_id: uuid,
      adjustment_type: z.enum(["waste", "trimming", "spoilage", "damage", "breakage", "missing", "giveaway", "personal_consumption", "other"]),
      quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
      reason: text("Reason"),
    }).parse(f(fd));
    await rpc("store_adjustment", { p_product: i.product_id, p_type: i.adjustment_type, p_quantity: i.quantity, p_reason: i.reason });
    return "Stock loss recorded.";
  });
}

// ----------------------------------------------------------------- sessions
const itemsSchema = z
  .array(z.object({ product_id: uuid, quantity: z.number().positive("Quantities must be greater than zero") }))
  .min(1, "Add at least one product with a quantity");

export async function openSession(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      employee_id: uuid,
      business_date: isoDate,
      opening_float: optionalMoney("Opening float"),
      notes: optionalText(300),
    }).parse(f(fd));
    const items = jsonField(fd, "items", itemsSchema);
    await rpc("open_session", {
      p_employee: i.employee_id, p_items: items, p_business_date: i.business_date,
      p_opening_float: i.opening_float, p_notes: i.notes || null,
    });
    return "Session opened. The employee can now see their stock.";
  });
}

export async function assignStock(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const session = uuid.parse(fd.get("session_id"));
    const items = jsonField(fd, "items", itemsSchema);
    await rpc("assign_stock", { p_session: session, p_items: items });
    return "Additional stock assigned.";
  });
}

export async function returnStock(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid, product_id: uuid,
      quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
      note: optionalText(200),
    }).parse(f(fd));
    await rpc("return_stock", { p_session: i.session_id, p_product: i.product_id, p_quantity: i.quantity, p_note: i.note || null });
    return "Stock returned to the store.";
  });
}

export async function ownerAdjustment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid, product_id: uuid,
      adjustment_type: z.string().min(1),
      quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
      reason: text("Reason"),
    }).parse(f(fd));
    await rpc("report_adjustment", {
      p_session: i.session_id, p_product: i.product_id, p_type: i.adjustment_type, p_quantity: i.quantity, p_reason: i.reason,
    });
    return "Adjustment recorded.";
  });
}

export async function updateSessionMoney(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid,
      opening_float: money("Opening float"),
      float_retained: money("Float kept"),
      momo_received: money("MoMo received"),
      reason: optionalText(200),
    }).parse(f(fd));
    await rpc("update_session_money", {
      p_session: i.session_id, p_opening_float: i.opening_float, p_float_retained: i.float_retained,
      p_momo_received: i.momo_received, p_reason: i.reason || null,
    });
    return "Cash details updated.";
  });
}

export async function reviewAdjustment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid.parse(fd.get("id"));
    const approve = fd.get("decision") === "approve";
    await rpc("review_adjustment", { p_adjustment: id, p_approve: approve, p_note: String(fd.get("note") ?? "") || null });
    return approve ? "Adjustment approved." : "Adjustment rejected.";
  });
}

export async function editClosingItem(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      item_id: uuid,
      remaining_qty: quantity("Remaining"),
      declared_sold_qty: z.string().optional(),
      reason: text("Reason"),
    }).parse(f(fd));
    const declared = i.declared_sold_qty?.trim() ? quantity("Sold").parse(i.declared_sold_qty) : null;
    await rpc("owner_edit_closing_item", {
      p_item: i.item_id, p_remaining: i.remaining_qty, p_declared: declared, p_reason: i.reason,
    });
    return "Closing count updated.";
  });
}

export async function resolveDiscrepancy(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      id: uuid,
      resolution: z.enum(["charged_as_sale", "recorded_as_loss"]),
      note: text("Note"),
    }).parse(f(fd));
    await rpc("resolve_discrepancy", { p_discrepancy: i.id, p_resolution: i.resolution, p_note: i.note });
    return i.resolution === "charged_as_sale" ? "Charged as sale — the employee must pay for it." : "Recorded as stock loss.";
  });
}

export async function returnToEmployee(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ session_id: uuid, reason: text("Reason") }).parse(f(fd));
    await rpc("return_session_to_employee", { p_session: i.session_id, p_reason: i.reason });
    return "Session reopened so the employee can correct the closing.";
  });
}

export async function closeSession(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const session = uuid.parse(fd.get("session_id"));
    const spoiled = jsonField(
      fd, "spoiled",
      z.array(z.object({ product_id: uuid, spoiled_qty: z.number().min(0) })),
    );
    await rpc("close_session", { p_session: session, p_spoiled: spoiled, p_note: String(fd.get("note") ?? "") || null });
    return "Session closed. Verified stock was carried forward to the store.";
  });
}

export async function correctClosedItem(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      item_id: uuid,
      sold_qty: quantity("Sold"),
      carry_forward_qty: quantity("Carried forward"),
      spoiled_qty: quantity("Spoiled"),
      unit_price: money("Price"),
      unit_cost: money("Cost"),
      reason: text("Reason"),
    }).parse(f(fd));
    await rpc("correct_closed_item", {
      p_item: i.item_id, p_sold: i.sold_qty, p_carry: i.carry_forward_qty, p_spoiled: i.spoiled_qty,
      p_unit_price: i.unit_price, p_unit_cost: i.unit_cost, p_reason: i.reason,
    });
    return "Correction saved and logged.";
  });
}

export async function reviewCorrectionRequest(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid.parse(fd.get("id"));
    const approve = fd.get("decision") === "approve";
    await rpc("review_correction_request", { p_request: id, p_approve: approve, p_note: String(fd.get("note") ?? "") || null });
    return approve ? "Request marked as done." : "Request rejected.";
  });
}

// ----------------------------------------------------------------- payments
export async function confirmPayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ id: uuid, received: money("Amount received"), note: optionalText(200) }).parse(f(fd));
    await rpc("confirm_payment", { p_payment: i.id, p_received: i.received, p_note: i.note || null });
    return "Payment confirmed.";
  });
}

export async function disputePayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ id: uuid, note: text("Reason") }).parse(f(fd));
    await rpc("dispute_payment", { p_payment: i.id, p_note: i.note });
    return "Payment marked as disputed.";
  });
}

export async function recordOwnerPayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid,
      kind: z.enum(["cash_handover", "momo_transfer", "bank_transfer", "direct_to_owner"]),
      method: z.enum(["cash", "momo", "bank"]),
      amount: money("Amount"),
      reference: optionalText(60),
      note: optionalText(200),
    }).parse(f(fd));
    await rpc("record_owner_payment", {
      p_session: i.session_id, p_kind: i.kind, p_method: i.method, p_amount: i.amount,
      p_reference: i.reference || null, p_note: i.note || null,
    });
    return "Payment recorded as received.";
  });
}

export async function correctClosedPayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ id: uuid, received: money("Amount"), reason: text("Reason") }).parse(f(fd));
    await rpc("correct_closed_payment", { p_payment: i.id, p_received: i.received, p_reason: i.reason });
    return "Payment corrected and logged.";
  });
}

export async function reviewCreditSale(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid.parse(fd.get("id"));
    const approve = fd.get("decision") === "approve";
    await rpc("review_credit_sale", { p_credit: id, p_approve: approve });
    return approve ? "Credit sale accepted." : "Credit sale rejected — the employee owes this amount.";
  });
}

export async function recordCreditRepayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      id: uuid,
      amount: money("Amount").refine((v) => v > 0, "Amount must be greater than zero"),
      method: z.enum(["cash", "momo", "bank"]),
    }).parse(f(fd));
    await rpc("record_credit_repayment", { p_credit: i.id, p_amount: i.amount, p_method: i.method });
    return "Repayment recorded.";
  });
}

export async function reviewExpense(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const id = uuid.parse(fd.get("id"));
    const approve = fd.get("decision") === "approve";
    await rpc("review_expense", { p_expense: id, p_approve: approve });
    return approve ? "Expense approved." : "Expense rejected.";
  });
}

// ----------------------------------------------------------------- expenses
const expenseSchema = z.object({
  expense_date: isoDate,
  department_id: z.string().transform((v) => (v === "1" ? 1 : v === "2" ? 2 : null)),
  category: z.enum(["transport", "electricity", "water", "wages", "cleaning", "rent", "other"]),
  description: text("Description", 200),
  amount: money("Amount").refine((v) => v > 0, "Amount must be greater than zero"),
  payment_method: z.enum(["cash", "momo", "bank"]),
});

export async function createExpense(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const owner = await assertOwner();
    const i = expenseSchema.parse(f(fd));
    const supabase = await createClient();
    const { error } = await supabase.from("expenses").insert({
      ...i, status: "approved", recorded_by: owner.id, approved_by: owner.id,
    });
    if (error) throw error;
    return "Expense recorded.";
  });
}

export async function voidExpense(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const id = uuid.parse(fd.get("id"));
    const supabase = await createClient();
    const { error } = await supabase.from("expenses").update({ status: "rejected" }).eq("id", id).is("session_id", null);
    if (error) throw error;
    return "Expense removed from the totals (kept in the activity log).";
  });
}

// ----------------------------------------------------------------- settings
export async function saveSettings(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const i = z.object({
      business_name: text("Business name", 80),
      address: optionalText(200),
      phone: optionalText(40),
      default_opening_float: optionalMoney("Default float"),
      allow_credit_sales: z.string().optional().transform((v) => v === "on"),
    }).parse(f(fd));
    const supabase = await createClient();
    const { error } = await supabase.from("business_settings").update({
      ...i, address: i.address || null, phone: i.phone || null,
    }).eq("id", true);
    if (error) throw error;
    return "Settings saved.";
  });
}
