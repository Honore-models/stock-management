import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/input";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ActionButton } from "@/components/forms/simple-action";
import { DeptBadge } from "@/components/status-badge";
import { createEmployee, resetEmployeePassword, setEmployeeActive, updateEmployee } from "@/app/actions/employees";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Employees" };

export default async function EmployeesPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("role", "employee").order("active", { ascending: false }).order("full_name");
  const employees = (data ?? []) as Profile[];
  return (
    <>
      <PageHeader title="Employees" description="Each employee signs in with a username and password and sees only their own sessions." />
      <Card className="mb-6">
        <CardHeader><CardTitle>Add an employee</CardTitle><CardDescription>Give them the username and password you set here.</CardDescription></CardHeader>
        <CardContent>
          <ActionForm action={createEmployee} resetOnSuccess className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Full name"><Input name="full_name" required /></Field>
            <Field label="Username"><Input name="username" required autoCapitalize="none" placeholder="e.g. jean" /></Field>
            <Field label="Phone"><Input name="phone" type="tel" /></Field>
            <Field label="Department"><Select name="department_id"><option value="1">Bar</option><option value="2">Butchery</option></Select></Field>
            <Field label="Password"><Input name="password" type="text" required minLength={6} autoComplete="new-password" /></Field>
            <div className="sm:col-span-2 lg:col-span-5"><SubmitButton>Create account</SubmitButton></div>
          </ActionForm>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {employees.map((e) => (
          <Card key={e.id} className={e.active ? "" : "opacity-70"}>
            <CardContent className="pt-4 sm:pt-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{e.full_name}</p>
                  <p className="text-xs text-muted">@{e.username}{e.phone ? ` · ${e.phone}` : ""} · since {formatDate(e.created_at)}</p>
                </div>
                <div className="flex gap-1"><DeptBadge departmentId={e.department_id} />{e.active ? null : <Badge variant="neutral">Inactive</Badge>}</div>
              </div>
              <details className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <summary className="cursor-pointer font-medium text-primary-700">Edit details</summary>
                <ActionForm action={updateEmployee} className="mt-3 grid gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <Field label="Full name"><Input name="full_name" defaultValue={e.full_name} required /></Field>
                  <Field label="Phone"><Input name="phone" defaultValue={e.phone ?? ""} /></Field>
                  <Field label="Department">
                    <Select name="department_id" defaultValue={String(e.department_id ?? 1)}><option value="1">Bar</option><option value="2">Butchery</option></Select>
                  </Field>
                  <div><SubmitButton size="sm">Save</SubmitButton></div>
                </ActionForm>
              </details>
              <details className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <summary className="cursor-pointer font-medium text-primary-700">Reset password</summary>
                <ActionForm action={resetEmployeePassword} resetOnSuccess className="mt-3 flex items-end gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <Field label="New password" className="flex-1"><Input name="password" required minLength={6} /></Field>
                  <SubmitButton size="default" variant="secondary">Set</SubmitButton>
                </ActionForm>
              </details>
              <div className="mt-3">
                <ActionButton
                  action={setEmployeeActive}
                  fields={{ id: e.id, active: e.active ? "false" : "true" }}
                  variant={e.active ? "outline" : "secondary"}
                  confirm={e.active ? `Deactivate ${e.full_name}? They will not be able to sign in.` : undefined}
                >
                  {e.active ? "Deactivate" : "Activate"}
                </ActionButton>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
