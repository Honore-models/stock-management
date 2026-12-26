import "server-only";
import { createClient } from "./supabase/server";
import { num } from "./format";
import type {
  CreditSale, DailySession, DailySummaryRow, Expense, Payment, Product, Profile, Sale,
  SessionItem, StockAdjustment, StockDiscrepancy,
} from "./types";

export type SessionItemWithProduct = SessionItem & { product: Pick<Product, "id" | "name" | "unit" | "category"> };
export type SessionWithEmployee = DailySession & { employee: Pick<Profile, "id" | "full_name"> | null };

export interface SessionDetail {
  session: SessionWithEmployee;
  items: SessionItemWithProduct[];
  payments: Payment[];
  adjustments: (StockAdjustment & { product: { name: string; unit: string } })[];
  discrepancies: StockDiscrepancy[];
  credit: CreditSale[];
  expenses: Expense[];
  sales: Sale[];
  corrections: { id: string; description: string; status: string; created_at: string; review_note: string | null }[];
}

export async function getSessionDetail(id: string): Promise<SessionDetail | null> {
  const supabase = await createClient();
  const { data: session } = await supabase
    .from("daily_sessions")
    .select("*, employee:profiles!daily_sessions_employee_id_fkey(id, full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!session) return null;
  const [items, payments, adjustments, discrepancies, credit, expenses, sales, corrections] = await Promise.all([
    supabase.from("session_items").select("*, product:products(id, name, unit, category)").eq("session_id", id).order("created_at"),
    supabase.from("payments").select("*").eq("session_id", id).order("created_at"),
    supabase.from("stock_adjustments").select("*, product:products(name, unit)").eq("session_id", id).order("created_at"),
    supabase.from("stock_discrepancies").select("*").eq("session_id", id),
    supabase.from("credit_sales").select("*").eq("session_id", id).order("created_at"),
    supabase.from("expenses").select("*").eq("session_id", id).order("created_at"),
    supabase.from("sales").select("*").eq("session_id", id).order("created_at", { ascending: false }),
    supabase.from("correction_requests").select("id, description, status, created_at, review_note").eq("session_id", id).order("created_at"),
  ]);
  return {
    session: session as SessionWithEmployee,
    items: (items.data ?? []) as SessionItemWithProduct[],
    payments: (payments.data ?? []) as Payment[],
    adjustments: (adjustments.data ?? []) as SessionDetail["adjustments"],
    discrepancies: (discrepancies.data ?? []) as StockDiscrepancy[],
    credit: (credit.data ?? []) as CreditSale[],
    expenses: (expenses.data ?? []) as Expense[],
    sales: (sales.data ?? []) as Sale[],
    corrections: (corrections.data ?? []) as SessionDetail["corrections"],
  };
}

/** Units an employee still holds during an open session (before counting). */
export function heldQty(i: SessionItem): number {
  return num(i.opening_qty) + num(i.added_qty) - num(i.returned_qty) - num(i.removed_qty) - num(i.recorded_sales_qty);
}

export function availableQty(i: SessionItem): number {
  return num(i.opening_qty) + num(i.added_qty) - num(i.returned_qty);
}

/** Money summary for a session's reconciliation panel. */
export function reconciliation(d: Pick<SessionDetail, "session" | "payments" | "credit" | "expenses">) {
  const s = d.session;
  const lineAmount = (p: Payment) => (p.status === "confirmed" ? num(p.confirmed_amount) : num(p.amount));
  const direct = d.payments.filter((p) => p.kind === "direct_to_owner" && p.status !== "disputed").reduce((a, p) => a + lineAmount(p), 0);
  const credit = d.credit.filter((c) => c.status !== "rejected").reduce((a, c) => a + num(c.amount), 0);
  const expenses = d.expenses.filter((e) => e.status === "approved").reduce((a, e) => a + num(e.amount), 0);
  const pendingExpenses = d.expenses.filter((e) => e.status === "pending").reduce((a, e) => a + num(e.amount), 0);
  const handovers = d.payments.filter((p) => p.kind !== "direct_to_owner");
  const cashLines = handovers.filter((p) => p.kind === "cash_handover" || p.kind === "bank_transfer");
  const momoLines = handovers.filter((p) => p.kind === "momo_transfer");
  const sum = (ls: Payment[], confirmedOnly: boolean) =>
    ls.filter((p) => (confirmedOnly ? p.status === "confirmed" : p.status !== "disputed")).reduce((a, p) => a + lineAmount(p), 0);

  const expectedCash = num(s.expected_cash);
  const expectedMomo = num(s.expected_momo);
  const cashSubmitted = sum(cashLines, false);
  const cashConfirmed = sum(cashLines, true);
  const momoSubmitted = sum(momoLines, false);
  const momoConfirmed = sum(momoLines, true);
  return {
    revenue: num(s.revenue),
    openingFloat: num(s.opening_float),
    floatRetained: num(s.float_retained),
    direct, credit, expenses, pendingExpenses,
    expectedCash, expectedMomo,
    expectedTotal: expectedCash + expectedMomo,
    cashSubmitted, cashConfirmed, momoSubmitted, momoConfirmed,
    cashDifference: cashConfirmed - expectedCash,
    momoDifference: momoConfirmed - expectedMomo,
    totalDifference: cashConfirmed + momoConfirmed - (expectedCash + expectedMomo),
  };
}

export async function getSummary(from: string, to: string): Promise<DailySummaryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_daily_summary", { p_from: from, p_to: to });
  if (error) throw error;
  return ((data ?? []) as DailySummaryRow[]).map((r) => ({
    ...r,
    revenue: num(r.revenue), cogs: num(r.cogs), qty_sold: num(r.qty_sold),
    losses: num(r.losses), expenses: num(r.expenses),
  }));
}

export interface DeptTotals {
  revenue: number; cogs: number; gross: number; losses: number; expenses: number; profit: number;
  qty: number; sessions: number; unclosed: number;
}

const empty = (): DeptTotals => ({ revenue: 0, cogs: 0, gross: 0, losses: 0, expenses: 0, profit: 0, qty: 0, sessions: 0, unclosed: 0 });

/** Totals for bar (1), butchery (2), shared expenses and combined — shared costs are deducted once. */
export function totals(rows: DailySummaryRow[]) {
  const bar = empty(), butchery = empty(), shared = empty(), combined = empty();
  for (const r of rows) {
    const t = r.department_id === 1 ? bar : r.department_id === 2 ? butchery : shared;
    for (const x of [t, combined]) {
      x.revenue += r.revenue; x.cogs += r.cogs; x.losses += r.losses; x.expenses += r.expenses;
      x.qty += r.department_id ? r.qty_sold : 0; x.sessions += r.sessions; x.unclosed += r.unclosed_sessions;
    }
  }
  for (const x of [bar, butchery, shared, combined]) {
    x.gross = x.revenue - x.cogs;
    x.profit = x.gross - x.losses - x.expenses;
  }
  return { bar, butchery, shared, combined };
}

/** The signed-in employee's current (not closed) session id, if any. */
export async function getMyActiveSessionId(employeeId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("daily_sessions").select("id").eq("employee_id", employeeId).neq("status", "closed")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.id ?? null;
}
