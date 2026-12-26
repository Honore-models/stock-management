"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Field, Input, NumberInput, Select } from "@/components/ui/input";
import { StockPicker, type PickerProduct } from "./stock-picker";
import { openSession } from "@/app/actions/owner";

export function OpenSessionForm({
  employees,
  products,
  today,
  defaultFloat,
  defaultDept,
}: {
  employees: { id: string; full_name: string; department_id: number; busy: boolean }[];
  products: PickerProduct[];
  today: string;
  defaultFloat: number;
  defaultDept: number;
}) {
  const router = useRouter();
  const [dept, setDept] = React.useState(defaultDept);
  const deptEmployees = employees.filter((e) => e.department_id === dept);
  return (
    <ActionForm action={openSession} onSuccess={() => router.push("/sessions?status=open")} className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Department">
          <Select value={String(dept)} onChange={(e) => setDept(Number(e.target.value))}>
            <option value="1">Bar</option>
            <option value="2">Butchery</option>
          </Select>
        </Field>
        <Field label="Employee">
          <Select name="employee_id" required defaultValue="" key={dept}>
            <option value="" disabled>Choose…</option>
            {deptEmployees.map((e) => (
              <option key={e.id} value={e.id} disabled={e.busy}>
                {e.full_name}{e.busy ? " (session not closed)" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Business date"><Input type="date" name="business_date" defaultValue={today} required /></Field>
        <Field label="Opening cash float (RWF)" hint="Change given to the employee"><NumberInput name="opening_float" defaultValue={String(defaultFloat)} /></Field>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-slate-700">Stock given {dept === 2 ? "(kg, decimals allowed)" : "(whole units)"}</p>
        <StockPicker key={dept} products={products.filter((p) => p.department_id === dept)} />
      </div>
      <Field label="Notes"><Input name="notes" /></Field>
      <div><SubmitButton size="lg" pendingText="Opening…">Open session and assign stock</SubmitButton></div>
    </ActionForm>
  );
}
