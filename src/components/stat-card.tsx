import * as React from "react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

export function StatCard({
  label,
  value,
  sub,
  tone = "default",
  icon,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "default" | "positive" | "negative" | "bar" | "butchery" | "warning";
  icon?: React.ReactNode;
}) {
  const toneClass = {
    default: "text-primary-900",
    positive: "text-emerald-700",
    negative: "text-red-600",
    bar: "text-bar-700",
    butchery: "text-butchery-700",
    warning: "text-amber-700",
  }[tone];
  const stripe = {
    default: "bg-primary-600",
    positive: "bg-emerald-500",
    negative: "bg-red-500",
    bar: "bg-bar-500",
    butchery: "bg-butchery-600",
    warning: "bg-amber-500",
  }[tone];
  return (
    <Card className="relative overflow-hidden p-4">
      <span className={cn("absolute inset-y-0 left-0 w-1", stripe)} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
        {icon ? <span className="text-slate-400 [&_svg]:size-4">{icon}</span> : null}
      </div>
      <p className={cn("tabular mt-2 text-2xl font-bold", toneClass)}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted">{sub}</p> : null}
    </Card>
  );
}
