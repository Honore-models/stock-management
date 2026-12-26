export type Role = "owner" | "employee";
export type DeptCode = "bar" | "butchery";
export type SessionStatus = "open" | "submitted" | "closed";
export type PaymentStatus = "pending" | "submitted" | "partially_paid" | "confirmed" | "discrepancy" | "closed";
export type PaymentMethod = "cash" | "momo" | "bank" | "credit";
export type PaymentKind = "cash_handover" | "momo_transfer" | "bank_transfer" | "direct_to_owner";
export type LineStatus = "submitted" | "confirmed" | "disputed";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type DiscrepancyStatus = "open" | "charged_as_sale" | "recorded_as_loss" | "corrected";
export type AdjustmentType =
  | "waste" | "trimming" | "spoilage" | "damage" | "breakage" | "missing"
  | "giveaway" | "personal_consumption" | "return_to_owner" | "other";
export type ExpenseCategory = "transport" | "electricity" | "water" | "wages" | "cleaning" | "rent" | "other";

export const DEPARTMENT_IDS: Record<DeptCode, number> = { bar: 1, butchery: 2 };
export const DEPARTMENT_CODES: Record<number, DeptCode> = { 1: "bar", 2: "butchery" };

export interface Profile {
  id: string;
  full_name: string;
  username: string;
  phone: string | null;
  role: Role;
  department_id: number | null;
  active: boolean;
  created_at: string;
}

export interface Product {
  id: string;
  department_id: number;
  name: string;
  category: string;
  unit: string;
  avg_cost: number;
  selling_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  active: boolean;
  created_at: string;
}

export interface DailySession {
  id: string;
  department_id: number;
  employee_id: string;
  business_date: string;
  status: SessionStatus;
  payment_status: PaymentStatus;
  opening_float: number;
  float_retained: number;
  momo_received: number;
  revenue: number;
  cogs: number;
  expected_cash: number;
  expected_momo: number;
  has_inferred_sales: boolean;
  received_confirmed_at: string | null;
  submitted_at: string | null;
  closed_at: string | null;
  notes: string | null;
  employee_notes: string | null;
  created_at: string;
}

export interface SessionItem {
  id: string;
  session_id: string;
  product_id: string;
  unit_price: number;
  unit_cost: number;
  opening_qty: number;
  added_qty: number;
  returned_qty: number;
  removed_qty: number;
  recorded_sales_qty: number;
  remaining_qty: number | null;
  declared_sold_qty: number | null;
  sold_qty: number | null;
  discrepancy_qty: number;
  sold_is_inferred: boolean;
  carry_forward_qty: number | null;
  spoiled_qty: number | null;
  received_confirmed: boolean;
}

export interface Payment {
  id: string;
  session_id: string;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  confirmed_amount: number | null;
  reference: string | null;
  status: LineStatus;
  note: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface StockAdjustment {
  id: string;
  session_id: string | null;
  session_item_id: string | null;
  product_id: string;
  adjustment_type: AdjustmentType;
  quantity: number;
  unit_cost: number;
  reason: string;
  status: ApprovalStatus;
  review_note: string | null;
  business_date: string;
  created_at: string;
}

export interface StockDiscrepancy {
  id: string;
  session_id: string;
  session_item_id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  explanation: string | null;
  status: DiscrepancyStatus;
  resolution_note: string | null;
}

export interface CreditSale {
  id: string;
  session_id: string | null;
  department_id: number;
  customer_name: string;
  customer_phone: string | null;
  amount: number;
  amount_paid: number;
  status: ApprovalStatus;
  business_date: string;
  created_at: string;
}

export interface Expense {
  id: string;
  expense_date: string;
  department_id: number | null;
  category: ExpenseCategory;
  description: string;
  amount: number;
  payment_method: PaymentMethod;
  session_id: string | null;
  status: ApprovalStatus;
  created_at: string;
}

export interface Sale {
  id: string;
  session_id: string;
  session_item_id: string;
  product_id: string;
  quantity: number;
  unit_price: number;
  amount: number;
  payment_method: PaymentMethod;
  voided: boolean;
  voided_reason: string | null;
  created_at: string;
}

export interface DailySummaryRow {
  business_date: string;
  department_id: number | null;
  revenue: number;
  cogs: number;
  qty_sold: number;
  losses: number;
  expenses: number;
  sessions: number;
  unclosed_sessions: number;
}

export interface Settings {
  business_name: string;
  address: string | null;
  phone: string | null;
  currency: string;
  timezone: string;
  allow_credit_sales: boolean;
  default_opening_float: number;
}

export type ActionResult = { ok: boolean; message?: string; error?: string; fieldErrors?: Record<string, string> };
export const initialActionResult: ActionResult = { ok: false };
