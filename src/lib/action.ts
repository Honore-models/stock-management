import "server-only";
import { z } from "zod";
import { refresh } from "next/cache";
import { createClient } from "./supabase/server";
import type { ActionResult } from "./types";

/** Turns a database/Zod error into a short message for the user. */
export function errorMessage(err: unknown): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message ?? "Please check the form.";
  }
  if (err && typeof err === "object" && "message" in err) {
    const m = String((err as { message: unknown }).message);
    if (m.includes("duplicate key")) return "That record already exists.";
    if (m.includes("violates check constraint")) return "A value is out of the allowed range.";
    if (m.includes("JWT") || m.includes("not authenticated")) return "Your session expired. Please sign in again.";
    return m;
  }
  return "Something went wrong. Please try again.";
}

export function ok(message?: string): ActionResult {
  return { ok: true, message };
}

export function fail(err: unknown): ActionResult {
  return { ok: false, error: errorMessage(err) };
}

/** Reads FormData into a plain object (repeated keys become arrays). */
export function formObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string") out[k] = v;
  });
  return out;
}


/** Calls a database function as the signed-in user; throws on error. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Runs a mutation, refreshes the current page and returns a result for the form. */
export async function run(fn: () => Promise<string | void>, fallback = "Saved."): Promise<ActionResult> {
  try {
    const message = await fn();
    refresh();
    return ok(message || fallback);
  } catch (e) {
    return fail(e);
  }
}

/** Parses a JSON array sent from a client form in a hidden input. */
export function jsonField<T>(fd: FormData, key: string, schema: z.ZodType<T>): T {
  const raw = fd.get(key);
  let parsed: unknown = [];
  try {
    parsed = raw ? JSON.parse(String(raw)) : [];
  } catch {
    throw new Error("The form data could not be read. Please try again.");
  }
  return schema.parse(parsed);
}
