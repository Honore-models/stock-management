import { requireOwner } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OwnerShell } from "@/components/owner-shell";

export default async function OwnerLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireOwner();
  const supabase = await createClient();
  const [settings, sessions, payments] = await Promise.all([
    supabase.from("business_settings").select("business_name").maybeSingle(),
    supabase.from("daily_sessions").select("id", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "submitted"),
  ]);
  return (
    <OwnerShell
      ownerName={profile.full_name}
      businessName={settings.data?.business_name ?? "Bar & Butchery"}
      counts={{ sessions: sessions.count ?? 0, payments: payments.count ?? 0 }}
    >
      {children}
    </OwnerShell>
  );
}
