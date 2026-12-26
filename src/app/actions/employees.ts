"use server";

import { z } from "zod";
import { assertOwner, loginEmail } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { run } from "@/lib/action";
import { optionalText, passwordSchema, text, usernameSchema, uuid } from "@/lib/schemas";
import type { ActionResult } from "@/lib/types";

export async function createEmployee(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const i = z.object({
      full_name: text("Name", 80),
      username: usernameSchema,
      phone: optionalText(30),
      department_id: z.coerce.number().int().min(1).max(2),
      password: passwordSchema,
    }).parse(Object.fromEntries(fd));

    const admin = createAdminClient();
    const { data: taken } = await admin.from("profiles").select("id").eq("username", i.username).maybeSingle();
    if (taken) throw new Error("That username is already used.");

    const { data, error } = await admin.auth.admin.createUser({
      email: loginEmail(i.username),
      password: i.password,
      email_confirm: true,
      user_metadata: { full_name: i.full_name },
    });
    if (error || !data.user) throw error ?? new Error("Could not create the account.");
    const { error: pErr } = await admin.from("profiles").insert({
      id: data.user.id, full_name: i.full_name, username: i.username, phone: i.phone || null,
      role: "employee", department_id: i.department_id,
    });
    if (pErr) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw pErr;
    }
    return `${i.full_name} can now sign in with username “${i.username}”.`;
  });
}

export async function updateEmployee(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const i = z.object({
      id: uuid,
      full_name: text("Name", 80),
      phone: optionalText(30),
      department_id: z.coerce.number().int().min(1).max(2),
    }).parse(Object.fromEntries(fd));
    const supabase = await createClient();
    const { data: open } = await supabase
      .from("daily_sessions").select("id, department_id").eq("employee_id", i.id).neq("status", "closed").maybeSingle();
    if (open && open.department_id !== i.department_id) {
      throw new Error("Close this employee's current session before moving them to another department.");
    }
    const { error } = await supabase.from("profiles").update({
      full_name: i.full_name, phone: i.phone || null, department_id: i.department_id,
    }).eq("id", i.id).eq("role", "employee");
    if (error) throw error;
    return "Employee updated.";
  });
}

export async function setEmployeeActive(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const owner = await assertOwner();
    const id = uuid.parse(fd.get("id"));
    const active = fd.get("active") === "true";
    if (id === owner.id) throw new Error("You cannot deactivate your own account.");
    const supabase = await createClient();
    const { error } = await supabase.from("profiles").update({ active }).eq("id", id).eq("role", "employee");
    if (error) throw error;
    const admin = createAdminClient();
    await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
    return active ? "Account activated." : "Account deactivated. They can no longer sign in.";
  });
}

export async function resetEmployeePassword(_p: ActionResult, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    await assertOwner();
    const i = z.object({ id: uuid, password: passwordSchema }).parse(Object.fromEntries(fd));
    const supabase = await createClient();
    const { data: emp } = await supabase.from("profiles").select("role").eq("id", i.id).maybeSingle();
    if (!emp || emp.role !== "employee") throw new Error("Employee not found.");
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(i.id, { password: i.password });
    if (error) throw error;
    return "Password changed. Give the new password to the employee.";
  });
}
