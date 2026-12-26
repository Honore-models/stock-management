import "server-only";
import { createClient } from "./supabase/server";
import { addDays } from "./dates";
import { num } from "./format";
import { getSummary, totals } from "./queries";
import { ADJUSTMENT_TYPE } from "./labels";
import type { AdjustmentType, DailySummaryRow } from "./types";

export type ReportType = "summary" | "pnl" | "products" | "inventory" | "payments" | "losses";
export type Grouping = "day" | "week" | "month";

export const REPORTS: Record<ReportType, string> = {
  summary: "Sales report",
  pnl: "Profit & loss",
  products: "Product performance",
  inventory: "Inventory movement",
  payments: "Employee payments",
  losses: "Stock loss & waste",
};

export interface Column { key: string; label: string; kind?: "money" | "qty" | "text" | "date" }
export interface Report { title: string; columns: Column[]; rows: Record<string, string | number | null>[]; totals?: Record<string, string | number | null>; notes?: string[] }

const deptName = (d: number | null) => (d === 1 ? "Bar" : d === 2 ? "Butchery" : "Shared");

function groupKey(date: string, g: Grouping): string {
  if (g === "month") return date.slice(0, 7);
  if (g === "week") {
    const dow = new Date(date + "T12:00:00Z").getUTCDay();
    return addDays(date, -((dow + 6) % 7));
  }
  return date;
}

function filterDept(rows: DailySummaryRow[], dept?: number) {
  if (!dept) return rows;
  return rows.filter((r) => r.department_id === dept);
}

export async function buildReport(type: ReportType, from: string, to: string, dept?: number, grouping: Grouping = "day"): Promise<Report> {
  const supabase = await createClient();

  if (type === "summary") {
    const rows = filterDept(await getSummary(from, to), dept);
    const groups = new Map<string, DailySummaryRow[]>();
    for (const r of rows) {
      const k = groupKey(r.business_date, grouping);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const out = [...groups.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([k, rs]) => {
      const t = totals(rs);
      return {
        period: grouping === "week" ? `Week of ${k}` : k,
        bar_revenue: t.bar.revenue, butchery_revenue: t.butchery.revenue, revenue: t.combined.revenue,
        cogs: t.combined.cogs, gross: t.combined.gross, losses: t.combined.losses, expenses: t.combined.expenses,
        profit: t.combined.profit, sessions: t.combined.sessions,
      };
    });
    const all = totals(rows).combined;
    return {
      title: `Sales report by ${grouping}`,
      columns: [
        { key: "period", label: "Period", kind: "text" },
        ...(dept === 2 ? [] : [{ key: "bar_revenue", label: "Bar revenue", kind: "money" as const }]),
        ...(dept === 1 ? [] : [{ key: "butchery_revenue", label: "Butchery revenue", kind: "money" as const }]),
        { key: "revenue", label: "Revenue", kind: "money" }, { key: "cogs", label: "Cost of goods", kind: "money" },
        { key: "gross", label: "Gross profit", kind: "money" }, { key: "losses", label: "Losses", kind: "money" },
        { key: "expenses", label: "Expenses", kind: "money" }, { key: "profit", label: "Profit after costs", kind: "money" },
        { key: "sessions", label: "Sessions", kind: "qty" },
      ],
      rows: out,
      totals: { period: "Total", bar_revenue: totals(rows).bar.revenue, butchery_revenue: totals(rows).butchery.revenue, revenue: all.revenue, cogs: all.cogs, gross: all.gross, losses: all.losses, expenses: all.expenses, profit: all.profit, sessions: all.sessions },
      notes: dept ? ["Department view excludes shared expenses."] : undefined,
    };
  }

  if (type === "pnl") {
    const t = totals(await getSummary(from, to));
    const metrics: [string, keyof typeof t.bar][] = [
      ["Revenue", "revenue"], ["Cost of goods sold", "cogs"], ["Gross profit", "gross"],
      ["Waste and losses", "losses"], ["Other expenses", "expenses"], ["Profit after recorded costs", "profit"],
    ];
    return {
      title: "Profit and loss",
      columns: [
        { key: "metric", label: "Metric", kind: "text" }, { key: "bar", label: "Bar", kind: "money" },
        { key: "butchery", label: "Butchery", kind: "money" }, { key: "shared", label: "Shared", kind: "money" },
        { key: "combined", label: "Combined", kind: "money" },
      ],
      rows: metrics.map(([label, k]) => ({ metric: label, bar: t.bar[k], butchery: t.butchery[k], shared: t.shared[k], combined: t.combined[k] })),
      notes: [
        "Profit is after recorded costs only — expenses not entered in the system are not included.",
        "Unsold stock stays in inventory and is not deducted. Employee shortfalls and unpaid customer credit are shown in the payments report, not as operating losses.",
        ...(t.combined.unclosed ? [`${t.combined.unclosed} session(s) in this period are not yet closed; figures may change.`] : []),
      ],
    };
  }

  if (type === "products") {
    const { data, error } = await supabase.rpc("report_product_performance", { p_from: from, p_to: to });
    if (error) throw error;
    const rows = (data ?? []).filter((r: { department_id: number }) => !dept || r.department_id === dept).map((r: Record<string, unknown>) => ({
      product: String(r.product_name), department: deptName(Number(r.department_id)), unit: Number(r.department_id) === 2 ? "kg" : String(r.unit),
      qty_sold: num(r.qty_sold), revenue: num(r.revenue), cogs: num(r.cogs), gross: num(r.revenue) - num(r.cogs),
      margin: num(r.revenue) ? `${(((num(r.revenue) - num(r.cogs)) / num(r.revenue)) * 100).toFixed(1)}%` : "—",
      loss_qty: num(r.loss_qty), loss_value: num(r.loss_value),
    }));
    return {
      title: "Product performance",
      columns: [
        { key: "product", label: "Product", kind: "text" }, { key: "department", label: "Dept", kind: "text" }, { key: "unit", label: "Unit", kind: "text" },
        { key: "qty_sold", label: "Sold", kind: "qty" }, { key: "revenue", label: "Revenue", kind: "money" }, { key: "cogs", label: "Cost", kind: "money" },
        { key: "gross", label: "Gross profit", kind: "money" }, { key: "margin", label: "Margin", kind: "text" },
        { key: "loss_qty", label: "Lost qty", kind: "qty" }, { key: "loss_value", label: "Loss value", kind: "money" },
      ],
      rows,
    };
  }

  if (type === "inventory") {
    let pq = supabase.from("products").select("id, name, unit, department_id, stock_qty, avg_cost").order("department_id").order("name");
    if (dept) pq = pq.eq("department_id", dept);
    const [{ data: products }, { data: moves }] = await Promise.all([
      pq,
      supabase.from("stock_movements").select("product_id, movement_type, from_location, to_location, quantity")
        .gte("created_at", `${from}T00:00:00+02:00`).lte("created_at", `${to}T23:59:59+02:00`).limit(10000),
    ]);
    const agg = new Map<string, Record<string, number>>();
    for (const m of moves ?? []) {
      const a = agg.get(m.product_id) ?? { purchased: 0, assigned: 0, returned: 0, sold: 0, lost: 0, carried: 0, corrected: 0 };
      const q = num(m.quantity);
      switch (m.movement_type) {
        case "purchase": a.purchased += q; break;
        case "assign": case "add": a.assigned += q; break;
        case "return": a.returned += q; break;
        case "sale": a.sold += q; break;
        case "loss": case "store_adjustment": a.lost += q; break;
        case "carry_forward": a.carried += q; break;
        case "correction": a.corrected += m.to_location === "store" ? q : -q; break;
      }
      agg.set(m.product_id, a);
    }
    return {
      title: "Inventory movement",
      columns: [
        { key: "product", label: "Product", kind: "text" }, { key: "department", label: "Dept", kind: "text" },
        { key: "purchased", label: "Purchased", kind: "qty" }, { key: "assigned", label: "Assigned", kind: "qty" },
        { key: "returned", label: "Returned", kind: "qty" }, { key: "sold", label: "Sold", kind: "qty" },
        { key: "lost", label: "Lost", kind: "qty" }, { key: "carried", label: "Carried fwd", kind: "qty" },
        { key: "stock", label: "Store now", kind: "qty" }, { key: "value", label: "Store value", kind: "money" },
      ],
      rows: (products ?? []).map((p) => ({
        product: p.name, department: deptName(p.department_id),
        ...(agg.get(p.id) ?? { purchased: 0, assigned: 0, returned: 0, sold: 0, lost: 0, carried: 0 }),
        stock: num(p.stock_qty), value: num(p.stock_qty) * num(p.avg_cost),
      })),
      notes: ["Assigning stock to an employee is a transfer, not a sale. Carried forward = verified remaining stock returned to the store at closing."],
    };
  }

  if (type === "payments") {
    let q = supabase
      .from("daily_sessions")
      .select("id, business_date, department_id, status, payment_status, revenue, expected_cash, expected_momo, employee:profiles!daily_sessions_employee_id_fkey(full_name), payments(kind, status, amount, confirmed_amount), credit_sales(amount, status)")
      .gte("business_date", from).lte("business_date", to).neq("status", "open")
      .order("business_date", { ascending: false });
    if (dept) q = q.eq("department_id", dept);
    const { data, error } = await q;
    if (error) throw error;
    const rows = (data ?? []).map((s) => {
      const confirmed = (s.payments ?? []).filter((p) => p.kind !== "direct_to_owner" && p.status === "confirmed").reduce((a, p) => a + num(p.confirmed_amount), 0);
      const submitted = (s.payments ?? []).filter((p) => p.kind !== "direct_to_owner").reduce((a, p) => a + num(p.amount), 0);
      const expected = num(s.expected_cash) + num(s.expected_momo);
      const credit = (s.credit_sales ?? []).filter((c) => c.status !== "rejected").reduce((a, c) => a + num(c.amount), 0);
      const emp = s.employee as unknown as { full_name: string } | null;
      return {
        date: s.business_date, employee: emp?.full_name ?? "", department: deptName(s.department_id),
        revenue: num(s.revenue), credit, expected, submitted, confirmed, difference: confirmed - expected, status: s.payment_status,
      };
    });
    const sum = (k: string) => rows.reduce((a, r) => a + num((r as Record<string, unknown>)[k]), 0);
    return {
      title: "Employee payments",
      columns: [
        { key: "date", label: "Date", kind: "date" }, { key: "employee", label: "Employee", kind: "text" }, { key: "department", label: "Dept", kind: "text" },
        { key: "revenue", label: "Sales", kind: "money" }, { key: "credit", label: "Unpaid credit", kind: "money" },
        { key: "expected", label: "Expected handover", kind: "money" }, { key: "submitted", label: "Submitted", kind: "money" },
        { key: "confirmed", label: "Confirmed", kind: "money" }, { key: "difference", label: "Difference", kind: "money" },
        { key: "status", label: "Status", kind: "text" },
      ],
      rows,
      totals: { date: "Total", revenue: sum("revenue"), credit: sum("credit"), expected: sum("expected"), submitted: sum("submitted"), confirmed: sum("confirmed"), difference: sum("difference") },
      notes: ["Payment differences and unpaid credit are tracked separately and are not counted as operating losses."],
    };
  }

  // losses
  const { data, error } = await supabase.rpc("report_losses", { p_from: from, p_to: to });
  if (error) throw error;
  const rows = (data ?? []).filter((r: { department_id: number }) => !dept || r.department_id === dept).map((r: Record<string, unknown>) => ({
    date: String(r.business_date), department: deptName(Number(r.department_id)), product: String(r.product_name), source: String(r.source),
    type: ADJUSTMENT_TYPE[r.loss_type as AdjustmentType] ?? String(r.loss_type).replace(/_/g, " "),
    quantity: num(r.quantity), unit: Number(r.department_id) === 2 ? "kg" : String(r.unit), value: num(r.value), note: (r.note as string) ?? "",
  }));
  return {
    title: "Stock loss and waste",
    columns: [
      { key: "date", label: "Date", kind: "date" }, { key: "department", label: "Dept", kind: "text" }, { key: "product", label: "Product", kind: "text" },
      { key: "source", label: "Where", kind: "text" }, { key: "type", label: "Type", kind: "text" }, { key: "quantity", label: "Qty", kind: "qty" },
      { key: "unit", label: "Unit", kind: "text" }, { key: "value", label: "Value at cost", kind: "money" }, { key: "note", label: "Note", kind: "text" },
    ],
    rows,
    totals: { date: "Total", value: rows.reduce((a: number, r: { value: number }) => a + r.value, 0) },
  };
}

export function toCSV(r: Report): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s; // guard against spreadsheet formula injection
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [r.columns.map((c) => esc(c.label)).join(",")];
  for (const row of r.rows) lines.push(r.columns.map((c) => esc(row[c.key])).join(","));
  if (r.totals) lines.push(r.columns.map((c) => esc(r.totals![c.key])).join(","));
  return "\uFEFF" + lines.join("\r\n");
}
