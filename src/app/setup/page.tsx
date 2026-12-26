import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { needsSetup } from "@/app/actions/auth";
import { SetupForm } from "./setup-form";
import { BrandMark } from "@/components/brand";

export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
  await connection(); // always check on request, never at build time
  if (!(await needsSetup())) redirect("/login");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-primary-900 to-primary-700 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandMark inverted />
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <h1 className="text-xl font-bold text-primary-900">Create the owner account</h1>
          <p className="mt-1 text-sm text-muted">
            This page only works once. The owner manages products, employees, payments and reports.
          </p>
          <SetupForm />
        </div>
      </div>
    </main>
  );
}
