"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input } from "@/components/ui/input";
import { createFirstOwner } from "@/app/actions/auth";

export function SetupForm() {
  return (
    <ActionForm action={createFirstOwner} className="mt-5 flex flex-col gap-4">
      <Field label="Business name" htmlFor="business_name">
        <Input id="business_name" name="business_name" required defaultValue="Bar & Butchery" />
      </Field>
      <Field label="Your full name" htmlFor="full_name">
        <Input id="full_name" name="full_name" required />
      </Field>
      <Field label="Email" htmlFor="email" hint="You can sign in with this email or your username.">
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </Field>
      <Field label="Username" htmlFor="username">
        <Input id="username" name="username" required autoCapitalize="none" placeholder="owner" />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" />
      </Field>
      <SubmitButton size="xl" pendingText="Creating…">Create owner account</SubmitButton>
    </ActionForm>
  );
}
