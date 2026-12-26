import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveRange } from "@/lib/dates";
import { formatDate, money, num, qty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { buildReport, REPORTS, type Grouping, type ReportType } from "@/lib/reports";
import { PageHeader } from "@/components/page-header";
import { RangeFilter } from "@/components/range-filter";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TFoot, TH, THead, TR } from "@/components/ui/table";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage(props: PageProps<"/reports">) {
  const sp = (await props.searchParams) as Record<string, string | undefined>;
  const type = (sp.type && sp.type in REPORTS ? sp.type : "summary") as ReportType;
  const range = resolveRange({ range: sp.range ?? "today", from: sp.from, to: sp.to });
  const deptCode = sp.dept === "bar" || sp.dept === "butchery" ? sp.dept : undefined;
  const dept = deptCode === "bar" ? 1 : deptCode === "butchery" ? 2 : undefined;
  const grouping = (["day", "week", "month"].includes(sp.group ?? "") ? sp.group : "day") as Grouping;
  const report = await buildReport(type, range.from, range.to, dept, grouping);
  const supabase = await createClient();
  const { data: settings } = await supabase.from("business_settings").select("business_name").maybeSingle();

  const base = { type, dept: deptCode, group: type === "summary" ? grouping : undefined, range: range.key, from: range.key === "custom" ? range.from : undefined, to: range.key === "custom" ? range.to : undefined };
  const href = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    Object.entries({ ...base, ...o }).forEach(([k, v]) => v && p.set(k, v));
    return `/reports?${p}`;
  };
  const csv = (() => {
    const p = new URLSearchParams();
    Object.entries({ ...base, from: range.from, to: range.to, range: "custom" }).forEach(([k, v]) => v && p.set(k, v));
    return `/api/reports/export?${p}`;
  })();
  const pill = (active: boolean) => cn("rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100", active && "bg-primary-700 text-white hover:bg-primary-700");
  const fmt = (v: unknown, kind?: string) =>
    v === null || v === undefined || v === "" ? "" : kind === "money" ? money(v, false) : kind === "qty" ? qty(v) : kind === "date" ? formatDate(String(v)) : String(v);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Filter by date and department, print or save as PDF, or export to CSV."
        actions={<><PrintButton /><a href={csv} className={buttonVariants({ variant: "default" })}><Download /> Export CSV</a></>}
      />
      <div className="no-print mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
          {(Object.keys(REPORTS) as ReportType[]).map((k) => <Link key={k} href={href({ type: k })} className={pill(type === k)}>{REPORTS[k]}</Link>)}
        </div>
        <div className="flex flex-wrap gap-2">
          {type !== "pnl" ? (
            <div className="flex gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
              <Link href={href({ dept: undefined })} className={pill(!deptCode)}>Combined</Link>
              <Link href={href({ dept: "bar" })} className={pill(deptCode === "bar")}>Bar</Link>
              <Link href={href({ dept: "butchery" })} className={pill(deptCode === "butchery")}>Butchery</Link>
            </div>
          ) : null}
          {type === "summary" ? (
            <div className="flex gap-1 rounded-lg bg-white p-1 shadow-sm ring-1 ring-border">
              {(["day", "week", "month"] as Grouping[]).map((g) => <Link key={g} href={href({ group: g })} className={pill(grouping === g)}>{g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}</Link>)}
            </div>
          ) : null}
        </div>
        <RangeFilter basePath="/reports" current={range.key} from={range.from} to={range.to} extra={{ type, dept: deptCode, group: base.group }} />
      </div>

      <Card>
        <CardHeader>
          <p className="hidden text-sm font-semibold print:block">{settings?.business_name}</p>
          <CardTitle className="text-lg">{report.title}{deptCode ? ` · ${deptCode === "bar" ? "Bar" : "Butchery"}` : ""}</CardTitle>
          <CardDescription>{formatDate(range.from)}{range.from !== range.to ? ` – ${formatDate(range.to)}` : ""} · amounts in RWF</CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-0">
          <Table>
            <THead>
              <TR>{report.columns.map((c) => <TH key={c.key} className={c.kind === "money" || c.kind === "qty" ? "text-right" : ""}>{c.label}</TH>)}</TR>
            </THead>
            <TBody>
              {report.rows.length === 0 ? <TR><TD colSpan={report.columns.length} className="py-8 text-center text-muted">No data for this period.</TD></TR> : null}
              {report.rows.map((r, i) => (
                <TR key={i} className={type === "pnl" && (r.metric === "Gross profit" || r.metric === "Profit after recorded costs") ? "font-semibold" : ""}>
                  {report.columns.map((c) => {
                    const v = r[c.key];
                    const neg = c.kind === "money" && num(v) < 0;
                    return <TD key={c.key} className={cn((c.kind === "money" || c.kind === "qty") && "tabular text-right", neg && "text-red-600")}>{fmt(v, c.kind)}</TD>;
                  })}
                </TR>
              ))}
            </TBody>
            {report.totals && report.rows.length ? (
              <TFoot>
                <TR>{report.columns.map((c) => <TD key={c.key} className={cn((c.kind === "money" || c.kind === "qty") && "tabular text-right", c.kind === "money" && num(report.totals![c.key]) < 0 && "text-red-600")}>{fmt(report.totals![c.key], c.kind)}</TD>)}</TR>
              </TFoot>
            ) : null}
          </Table>
          {report.notes?.length ? (
            <ul className="mt-3 list-inside list-disc px-4 text-xs text-muted">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
