import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, NumberInput } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { saveSettings } from "@/app/actions/owner";
import type { Settings } from "@/lib/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("business_settings").select("*").maybeSingle();
  const s = (data ?? {}) as Partial<Settings>;
  return (
    <>
      <PageHeader title="Settings" description="Business details and preferences." />
      <Card className="max-w-2xl">
        <CardHeader><CardTitle>Business</CardTitle><CardDescription>Currency: {s.currency ?? "RWF"} · Time zone: {s.timezone ?? "Africa/Kigali"}</CardDescription></CardHeader>
        <CardContent>
          <ActionForm action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <Field label="Business name" className="sm:col-span-2"><Input name="business_name" defaultValue={s.business_name} required /></Field>
            <Field label="Address"><Input name="address" defaultValue={s.address ?? ""} /></Field>
            <Field label="Phone"><Input name="phone" defaultValue={s.phone ?? ""} /></Field>
            <Field label="Default opening cash float (RWF)"><NumberInput name="default_opening_float" defaultValue={String(s.default_opening_float ?? 0)} /></Field>
            <label className="flex items-center gap-2 self-end pb-3 text-sm">
              <input type="checkbox" name="allow_credit_sales" defaultChecked={s.allow_credit_sales ?? true} className="size-4 accent-primary-700" />
              Allow employees to record credit sales
            </label>
            <div className="sm:col-span-2"><SubmitButton>Save settings</SubmitButton></div>
          </ActionForm>
        </CardContent>
      </Card>
    </>
  );
}
