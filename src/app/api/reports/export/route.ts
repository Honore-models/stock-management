import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth";
import { resolveRange } from "@/lib/dates";
import { buildReport, toCSV, REPORTS, type Grouping, type ReportType } from "@/lib/reports";

export async function GET(request: NextRequest) {
  const profile = await getCurrentProfile();
  if (!profile || !profile.active || profile.role !== "owner") {
    return NextResponse.json({ error: "Not authorised" }, { status: 403 });
  }
  const sp = Object.fromEntries(request.nextUrl.searchParams) as Record<string, string | undefined>;
  const type = (sp.type && sp.type in REPORTS ? sp.type : "summary") as ReportType;
  const range = resolveRange({ range: sp.range ?? "month", from: sp.from, to: sp.to });
  const dept = sp.dept === "bar" ? 1 : sp.dept === "butchery" ? 2 : undefined;
  const grouping = (["day", "week", "month"].includes(sp.group ?? "") ? sp.group : "day") as Grouping;
  const report = await buildReport(type, range.from, range.to, dept, grouping);
  const name = `${type}_${sp.dept ?? "all"}_${range.from}_${range.to}.csv`;
  return new NextResponse(toCSV(report), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
