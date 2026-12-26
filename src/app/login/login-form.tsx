"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input } from "@/components/ui/input";
import { signIn } from "@/app/actions/auth";

export function LoginForm() {
  return (
    <ActionForm action={signIn} className="mt-5 flex flex-col gap-4">
      <Field label="Username or email" htmlFor="login">
        <Input id="login" name="login" autoComplete="username" autoCapitalize="none" required className="h-12" />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-12" />
      </Field>
      <SubmitButton size="xl" pendingText="Signing in…">Sign in</SubmitButton>
    </ActionForm>
  );
}
