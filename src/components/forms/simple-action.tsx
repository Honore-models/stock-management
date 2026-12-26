"use client";

import * as React from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import type { ButtonProps } from "@/components/ui/button";
import type { ActionResult } from "@/lib/types";

/** A one-button form (approve, reject, activate…) with hidden fields. */
export function ActionButton({
  action,
  fields,
  children,
  confirm,
  variant = "outline",
  size = "sm",
  pendingText,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  fields: Record<string, string>;
  children: React.ReactNode;
  confirm?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  pendingText?: string;
}) {
  return (
    <ActionForm action={action} confirm={confirm} className="inline-flex flex-col">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton variant={variant} size={size} pendingText={pendingText ?? "…"}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
