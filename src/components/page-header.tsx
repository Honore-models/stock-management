import * as React from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  accent,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  accent?: "bar" | "butchery";
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="flex items-start gap-3">
        {accent ? (
          <span
            className={cn("mt-1 h-8 w-1.5 rounded-full", accent === "bar" ? "bg-bar-500" : "bg-butchery-600")}
            aria-hidden
          />
        ) : null}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-primary-900">{title}</h1>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="no-print flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-white px-6 py-10 text-center">
      <p className="font-semibold text-slate-700">{title}</p>
      {children ? <div className="mt-1 text-sm text-muted">{children}</div> : null}
    </div>
  );
}
