import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { kigaliToday } from "@/lib/dates";
import { num } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { OpenSessionForm } from "@/components/forms/open-session-form";

export const metadata: Metadata = { title: "Open session" };

export default async function NewSessionPage(props: PageProps<"/sessions/new">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const supabase = await createClient();
  const [{ data: employees }, { data: busy }, { data: products }, { data: settings }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, department_id").eq("role", "employee").eq("active", true).order("full_name"),
    supabase.from("daily_sessions").select("employee_id").neq("status", "closed"),
    supabase.from("products").select("id, name, unit, selling_price, stock_qty, department_id").eq("active", true).gt("stock_qty", 0).order("name"),
    supabase.from("business_settings").select("default_opening_float").maybeSingle(),
  ]);
  const busyIds = new Set((busy ?? []).map((b) => b.employee_id));
  return (
    <>
      <PageHeader title="Open a daily session" description="Assigning stock transfers responsibility to the employee. It is not a sale." />
      <Card>
        <CardContent className="pt-5 sm:pt-5">
          <OpenSessionForm
            employees={(employees ?? []).map((e) => ({ ...e, department_id: e.department_id ?? 1, busy: busyIds.has(e.id) }))}
            products={(products ?? []).map((p) => ({ ...p, selling_price: num(p.selling_price), stock_qty: num(p.stock_qty) }))}
            today={kigaliToday()}
            defaultFloat={num(settings?.default_opening_float)}
            defaultDept={sp.dept === "butchery" ? 2 : 1}
          />
        </CardContent>
      </Card>
    </>
  );
}
