import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-ink shadow-xs placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:border-primary-400 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70 sm:text-sm",
        className,
      )}
      {...props}
    />
  );
}

/** Numeric field that opens the number pad on phones. */
export function NumberInput({
  decimals = false,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { decimals?: boolean }) {
  return (
    <Input
      type="text"
      inputMode={decimals ? "decimal" : "numeric"}
      pattern={decimals ? "[0-9]*[.,]?[0-9]*" : "[0-9]*"}
      autoComplete="off"
      className={cn("tabular text-right", className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-20 w-full rounded-lg border border-border bg-white px-3 py-2 text-base shadow-xs placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-11 w-full rounded-lg border border-border bg-white px-3 text-base text-ink shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:text-sm",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium text-slate-700", className)} {...props} />;
}

export function Field({
  label,
  hint,
  htmlFor,
  className,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
