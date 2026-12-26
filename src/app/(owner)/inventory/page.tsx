import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { kigaliToday, resolveRange } from "@/lib/dates";
import { formatDate, formatDateTime, money, num, qty } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { DeptBadge } from "@/components/status-badge";
import { PurchaseForm, StoreAdjustmentForm } from "@/components/forms/inventory-forms";
import type { Product } from "@/lib/types";

export const metadata: Metadata = { title: "Inventory" };

const MOVEMENT: Record<string, string> = {
  purchase: "Purchase", assign: "Assigned", add: "Added", return: "Returned", sale: "Sold",
  loss: "Loss", carry_forward: "Carried forward", store_adjustment: "Store loss", correction: "Correction",
};

export default async function InventoryPage(props: PageProps<"/inventory">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const range = resolveRange({ range: sp.range ?? "week", from: sp.from, to: sp.to });
  const supabase = await createClient();
  const [{ data: products }, { data: held }, { data: batches }, { data: moves }] = await Promise.all([
    supabase.from("products").select("*").eq("active", true).order("department_id").order("name"),
    supabase
      .from("session_items")
      .select("product_id, opening_qty, added_qty, returned_qty, removed_qty, recorded_sales_qty, session:daily_sessions!inner(status)")
      .neq("session.status", "closed"),
    supabase
      .from("inventory_batches")
      .select("*, product:products(name, unit, department_id)")
      .gte("purchase_date", range.from).lte("purchase_date", range.to)
      .order("purchase_date", { ascending: false }).limit(200),
    supabase
      .from("stock_movements")
      .select("*, product:products(name, unit, department_id)")
      .gte("created_at", `${range.from}T00:00:00+02:00`).lte("created_at", `${range.to}T23:59:59+02:00`)
      .order("created_at", { ascending: false }).limit(300),
  ]);
  const list = (products ?? []) as Product[];
  const withEmployees = new Map<string, number>();
  for (const h of held ?? []) {
    const v = num(h.opening_qty) + num(h.added_qty) - num(h.returned_qty) - num(h.removed_qty) - num(h.recorded_sales_qty);
    withEmployees.set(h.product_id, (withEmployees.get(h.product_id) ?? 0) + v);
  }

  return (
    <>
      <PageHeader title="Inventory" description="Stock in the store, stock with employees, purchases and every movement." />

      <Card className="mb-6">
        <CardHeader><CardTitle>Stock levels</CardTitle><CardDescription>Value is at weighted average cost.</CardDescription></CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead>
              <TR><TH>Product</TH><TH>Dept</TH><TH className="text-right">In store</TH><TH className="text-right">With employees*</TH><TH className="text-right">Avg cost</TH><TH className="text-right">Store value</TH><TH /></TR>
            </THead>
            <TBody>
              {list.map((p) => {
                const w = p.department_id === 2;
                const low = num(p.stock_qty) <= num(p.low_stock_threshold);
                return (
                  <TR key={p.id}>
                    <TD className="font-medium">{p.name}</TD>
                    <TD><DeptBadge departmentId={p.department_id} /></TD>
                    <TD className="tabular text-right">{qty(p.stock_qty, p.unit, w)}</TD>
                    <TD className="tabular text-right text-muted">{qty(withEmployees.get(p.id) ?? 0, p.unit, w)}</TD>
                    <TD className="tabular text-right">{money(p.avg_cost, false)}</TD>
                    <TD className="tabular text-right">{money(num(p.stock_qty) * num(p.avg_cost), false)}</TD>
                    <TD>{low ? <Badge variant="danger">Low</Badge> : null}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <p className="px-4 pt-2 text-xs text-muted">* Assigned in open sessions, minus recorded sales and approved removals (before closing count).</p>
        </CardContent>
      </Card>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Record a purchase</CardTitle><CardDescription>Adds stock to the store and updates the weighted average cost.</CardDescription></CardHeader>
          <CardContent><PurchaseForm products={list} today={kigaliToday()} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Store loss</CardTitle><CardDescription>Stock damaged or spoiled in the store (not with an employee).</CardDescription></CardHeader>
          <CardContent><StoreAdjustmentForm products={list} /></CardContent>
        </Card>
      </div>

      <div className="mb-4"><RangeFilter basePath="/inventory" current={range.key} from={range.from} to={range.to} /></div>

      <Card className="mb-6">
        <CardHeader><CardTitle>Purchases</CardTitle><CardDescription>{range.label}</CardDescription></CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead><TR><TH>Date</TH><TH>Product</TH><TH className="text-right">Quantity</TH><TH className="text-right">Unit cost</TH><TH className="text-right">Total</TH><TH>Supplier</TH><TH>Ref</TH></TR></THead>
            <TBody>
              {(batches ?? []).length === 0 ? <TR><TD colSpan={7} className="py-6 text-center text-muted">No purchases in this period.</TD></TR> : null}
              {(batches ?? []).map((b) => (
                <TR key={b.id}>
                  <TD>{formatDate(b.purchase_date)}</TD>
                  <TD>{b.product?.name}</TD>
                  <TD className="tabular text-right">{qty(b.quantity, b.product?.unit, b.product?.department_id === 2)}</TD>
                  <TD className="tabular text-right">{money(b.unit_cost, false)}</TD>
                  <TD className="tabular text-right font-medium">{money(b.total_cost, false)}</TD>
                  <TD>{b.supplier ?? "—"}</TD>
                  <TD>{b.batch_ref ?? "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Stock movements</CardTitle><CardDescription>Every transfer of stock and responsibility · {range.label}</CardDescription></CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead><TR><TH>When</TH><TH>Product</TH><TH>Movement</TH><TH>From → To</TH><TH className="text-right">Quantity</TH><TH className="text-right">Value (cost)</TH><TH>Note</TH></TR></THead>
            <TBody>
              {(moves ?? []).length === 0 ? <TR><TD colSpan={7} className="py-6 text-center text-muted">No movements in this period.</TD></TR> : null}
              {(moves ?? []).map((m) => (
                <TR key={m.id}>
                  <TD className="whitespace-nowrap">{formatDateTime(m.created_at)}</TD>
                  <TD>{m.product?.name}</TD>
                  <TD><Badge variant={m.to_location === "loss" ? "danger" : m.movement_type === "sale" ? "success" : "neutral"}>{MOVEMENT[m.movement_type] ?? m.movement_type}</Badge></TD>
                  <TD className="text-xs text-muted capitalize">{m.from_location} → {m.to_location}</TD>
                  <TD className="tabular text-right">{qty(m.quantity, m.product?.unit, m.product?.department_id === 2)}</TD>
                  <TD className="tabular text-right">{money(num(m.quantity) * num(m.unit_cost), false)}</TD>
                  <TD className="max-w-56 truncate text-xs text-muted">{m.note ?? ""}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
