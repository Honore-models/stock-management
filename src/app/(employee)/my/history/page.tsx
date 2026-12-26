import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireEmployee } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { PaymentStatusBadge, SessionStatusBadge } from "@/components/status-badge";
import { StepHeader } from "@/components/employee/no-session";
import type { DailySession } from "@/lib/types";

export const metadata: Metadata = { title: "My history" };

export default async function HistoryPage() {
  const me = await requireEmployee();
  const supabase = await createClient();
  const { data } = await supabase.from("daily_sessions").select("*").eq("employee_id", me.id).order("business_date", { ascending: false }).limit(60);
  const list = (data ?? []) as DailySession[];
  return (
    <>
      <StepHeader title="My history">Your past days, sales and payments.</StepHeader>
      <Card>
        <CardContent className="divide-y divide-border px-0 pt-0 sm:px-0 sm:pt-0">
          {list.length === 0 ? <p className="p-4 text-sm text-muted">No sessions yet.</p> : null}
          {list.map((s) => (
            <Link key={s.id} href={`/my/history/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <div className="flex-1">
                <p className="font-semibold">{formatDate(s.business_date)}</p>
                <div className="mt-1 flex flex-wrap gap-1"><SessionStatusBadge status={s.status} /><PaymentStatusBadge status={s.payment_status} /></div>
              </div>
              <span className="tabular font-semibold">{s.status === "open" ? "—" : money(s.revenue)}</span>
              <ChevronRight className="size-4 text-slate-400" />
            </Link>
          ))}
        </CardContent>
      </Card>
    </>
  );
}
