import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { needsSetup } from "@/app/actions/auth";
import { LoginForm } from "./login-form";
import { BrandMark } from "@/components/brand";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const profile = await getCurrentProfile();
  if (profile?.active) redirect(profile.role === "owner" ? "/dashboard" : "/my");
  const setup = await needsSetup();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-primary-900 to-primary-700 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <BrandMark inverted />
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <h1 className="text-xl font-bold text-primary-900">Sign in</h1>
          <p className="mt-1 text-sm text-muted">Use the username and password the owner gave you.</p>
          {sp.reason === "inactive" ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Your account is inactive or your session ended.
            </p>
          ) : null}
          <LoginForm />
          {setup ? (
            <p className="mt-4 text-center text-sm text-muted">
              First time here?{" "}
              <Link href="/setup" className="font-semibold text-primary-700 hover:underline">
                Create the owner account
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
