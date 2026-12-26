import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import type { Profile } from "./types";

/** The signed-in user's profile, or null. Cached per request. */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return (data as Profile) ?? null;
});

export async function requireProfile(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.active) redirect("/login?reason=inactive");
  return profile;
}

/** For owner pages. Employees are sent to their own area. */
export async function requireOwner(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "owner") redirect("/my");
  return profile;
}

export async function requireEmployee(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "employee") redirect("/dashboard");
  return profile;
}

/** For server actions: throws instead of redirecting. */
export async function assertOwner(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile || !profile.active || profile.role !== "owner") {
    throw new Error("Only the owner can do this.");
  }
  return profile;
}

export const STAFF_EMAIL_DOMAIN = process.env.STAFF_EMAIL_DOMAIN || "staff.local";

/** Employees sign in with a simple username; it maps to a private login email. */
export function loginEmail(usernameOrEmail: string): string {
  const v = usernameOrEmail.trim().toLowerCase();
  return v.includes("@") ? v : `${v}@${STAFF_EMAIL_DOMAIN}`;
}
