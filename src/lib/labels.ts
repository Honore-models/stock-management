import type {
  AdjustmentType, ApprovalStatus, DiscrepancyStatus, ExpenseCategory, LineStatus,
  PaymentKind, PaymentMethod, PaymentStatus, SessionStatus,
} from "./types";

export const SESSION_STATUS: Record<SessionStatus, string> = {
  open: "Open",
  submitted: "Awaiting review",
  closed: "Closed",
};

export const PAYMENT_STATUS: Record<PaymentStatus, string> = {
  pending: "Pending",
  submitted: "Submitted",
  partially_paid: "Partially paid",
  confirmed: "Confirmed",
  discrepancy: "Discrepancy",
  closed: "Closed",
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  cash: "Cash",
  momo: "Mobile Money",
  bank: "Bank transfer",
  credit: "Credit",
};

export const PAYMENT_KIND: Record<PaymentKind, string> = {
  cash_handover: "Cash handed over",
  momo_transfer: "MoMo sent to owner",
  bank_transfer: "Bank transfer to owner",
  direct_to_owner: "Paid directly to owner",
};

export const LINE_STATUS: Record<LineStatus, string> = {
  submitted: "Awaiting confirmation",
  confirmed: "Confirmed",
  disputed: "Disputed",
};

export const APPROVAL_STATUS: Record<ApprovalStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

export const DISCREPANCY_STATUS: Record<DiscrepancyStatus, string> = {
  open: "Needs review",
  charged_as_sale: "Charged as sale",
  recorded_as_loss: "Recorded as loss",
  corrected: "Corrected",
};

export const ADJUSTMENT_TYPE: Record<AdjustmentType, string> = {
  waste: "Waste",
  trimming: "Trimming",
  spoilage: "Spoiled",
  damage: "Damaged",
  breakage: "Broken",
  missing: "Missing",
  giveaway: "Giveaway",
  personal_consumption: "Personal consumption",
  return_to_owner: "Returned to owner",
  other: "Other",
};

export const BAR_ADJUSTMENTS: AdjustmentType[] = ["breakage", "damage", "missing", "giveaway", "personal_consumption", "return_to_owner", "other"];
export const BUTCHERY_ADJUSTMENTS: AdjustmentType[] = ["waste", "trimming", "spoilage", "missing", "giveaway", "personal_consumption", "return_to_owner", "other"];

export const EXPENSE_CATEGORY: Record<ExpenseCategory, string> = {
  transport: "Transport",
  electricity: "Electricity",
  water: "Water",
  wages: "Employee wages",
  cleaning: "Cleaning supplies",
  rent: "Rent",
  other: "Other",
};
