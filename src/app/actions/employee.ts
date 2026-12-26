"use server";

import { z } from "zod";
import { jsonField, rpc, run } from "@/lib/action";
import { optionalMoney, optionalText, quantity, text, uuid } from "@/lib/schemas";
import type { ActionResult } from "@/lib/types";

const f = (fd: FormData) => Object.fromEntries(fd) as Record<string, string>;

export async function confirmReceipt(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await rpc("confirm_receipt", { p_session: uuid.parse(fd.get("session_id")) });
    return "Thank you — you confirmed the stock you received.";
  });
}

export async function recordSale(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid, product_id: uuid,
      quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
      payment_method: z.enum(["cash", "momo", "bank", "credit"]),
    }).parse(f(fd));
    await rpc("record_sale", { p_session: i.session_id, p_product: i.product_id, p_quantity: i.quantity, p_method: i.payment_method });
    return "Sale recorded.";
  });
}

export async function voidSale(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ id: uuid, reason: text("Reason") }).parse(f(fd));
    await rpc("void_sale", { p_sale: i.id, p_reason: i.reason });
    return "Sale cancelled.";
  });
}

export async function reportAdjustment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid, product_id: uuid,
      adjustment_type: z.enum(["waste", "trimming", "spoilage", "damage", "breakage", "missing", "giveaway", "personal_consumption", "return_to_owner", "other"]),
      quantity: quantity("Quantity").refine((v) => v > 0, "Quantity must be greater than zero"),
      reason: text("Explanation"),
    }).parse(f(fd));
    await rpc("report_adjustment", {
      p_session: i.session_id, p_product: i.product_id, p_type: i.adjustment_type, p_quantity: i.quantity, p_reason: i.reason,
    });
    return "Reported. The owner will review it.";
  });
}

export async function submitClosing(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const session = uuid.parse(fd.get("session_id"));
    const items = jsonField(
      fd, "items",
      z.array(z.object({
        product_id: uuid,
        remaining_qty: z.number().min(0, "Remaining cannot be negative"),
        declared_sold_qty: z.number().min(0).nullable(),
      })).min(1),
    );
    await rpc("submit_closing", { p_session: session, p_items: items, p_notes: String(fd.get("notes") ?? "") || null });
    return "Closing stock submitted. Now submit your payment.";
  });
}

export async function submitPayment(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({
      session_id: uuid,
      cash: optionalMoney("Cash"),
      momo_received: optionalMoney("MoMo received"),
      momo_transferred: optionalMoney("MoMo sent"),
      bank: optionalMoney("Bank transfer"),
      direct_to_owner: optionalMoney("Paid to owner"),
      float_retained: optionalMoney("Float kept"),
      reference: optionalText(60),
      note: optionalText(300),
    }).parse(f(fd));
    const credit = jsonField(fd, "credit", z.array(z.object({
      customer_name: z.string().trim().min(1, "Customer name is required"),
      customer_phone: z.string().optional().default(""),
      amount: z.number().positive("Credit amount must be more than zero"),
    })));
    const expenses = jsonField(fd, "expenses", z.array(z.object({
      category: z.enum(["transport", "electricity", "water", "wages", "cleaning", "rent", "other"]),
      description: z.string().trim().min(1, "Describe each expense"),
      amount: z.number().positive("Expense amount must be more than zero"),
    })));
    await rpc("submit_payment", {
      p_session: i.session_id, p_cash: i.cash, p_momo_received: i.momo_received,
      p_momo_transferred: i.momo_transferred, p_bank: i.bank, p_direct_to_owner: i.direct_to_owner,
      p_float_retained: i.float_retained, p_reference: i.reference || null,
      p_credit: credit, p_expenses: expenses, p_note: i.note || null,
    });
    return "Payment submitted. The owner will confirm what they received.";
  });
}

export async function requestCorrection(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const i = z.object({ session_id: uuid, description: text("Description", 500) }).parse(f(fd));
    await rpc("request_correction", { p_session: i.session_id, p_description: i.description });
    return "Correction request sent to the owner.";
  });
}
