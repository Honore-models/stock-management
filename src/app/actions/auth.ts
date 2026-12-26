"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loginEmail } from "@/lib/auth";
import { fail } from "@/lib/action";
import { passwordSchema, usernameSchema } from "@/lib/schemas";
import type { ActionResult } from "@/lib/types";

export async function signIn(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const login = String(fd.get("login") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!login || !password) return { ok: false, error: "Enter your username and password." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail(login), password });
  if (error || !data.user) return { ok: false, error: "Wrong username or password." };

  const { data: profile } = await supabase.from("profiles").select("role, active").eq("id", data.user.id).maybeSingle();
  if (!profile || !profile.active) {
    await supabase.auth.signOut();
    return { ok: false, error: "This account is not active. Ask the owner." };
  }
  redirect(profile.role === "owner" ? "/dashboard" : "/my");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** True when no owner account exists yet (first run). */
export async function needsSetup(): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner");
    return (count ?? 0) === 0;
  } catch {
    return false;
  }
}

const setupSchema = z.object({
  full_name: z.string().trim().min(2, "Enter your name"),
  business_name: z.string().trim().min(2, "Enter the business name"),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  username: usernameSchema,
  password: passwordSchema,
});

export async function createFirstOwner(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    if (!(await needsSetup())) return { ok: false, error: "Setup is already complete. Please sign in." };
    const input = setupSchema.parse(Object.fromEntries(fd));
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      user_metadata: { full_name: input.full_name },
    });
    if (error || !data.user) throw error ?? new Error("Could not create the account");
    const { error: pErr } = await admin.from("profiles").insert({
      id: data.user.id,
      full_name: input.full_name,
      username: input.username,
      role: "owner",
    });
    if (pErr) {
      await admin.auth.admin.deleteUser(data.user.id);
      throw pErr;
    }
    await admin.from("business_settings").update({ business_name: input.business_name }).eq("id", true);

    const supabase = await createClient();
    await supabase.auth.signInWithPassword({ email: input.email, password: input.password });
  } catch (e) {
    return fail(e);
  }
  redirect("/dashboard");
}
