"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, History, Home, LogOut, ShoppingBag, Trash2, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "@/app/actions/auth";

const TABS = [
  { href: "/my", label: "Today", icon: Home },
  { href: "/my/sales", label: "Sales", icon: ShoppingBag },
  { href: "/my/waste", label: "Waste", icon: Trash2 },
  { href: "/my/closing", label: "Closing", icon: ClipboardCheck },
  { href: "/my/payment", label: "Payment", icon: Wallet },
  { href: "/my/history", label: "History", icon: History },
];

export function EmployeeShell({ children, name, dept }: { children: React.ReactNode; name: string; dept: number | null }) {
  const pathname = usePathname();
  const isBar = dept === 1;
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-primary-900 px-4 py-3 text-white">
        <div>
          <p className="text-sm font-semibold">{name}</p>
          <p className={cn("text-xs", isBar ? "text-bar-100" : "text-butchery-100")}>{isBar ? "Bar" : "Butchery"}</p>
        </div>
        <form action={signOut}>
          <button className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm hover:bg-white/10" aria-label="Sign out">
            <LogOut className="size-4" /> Sign out
          </button>
        </form>
      </header>
      <div className={cn("h-1", isBar ? "bg-bar-500" : "bg-butchery-600")} />
      <main className="flex-1 px-4 pb-28 pt-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white pb-[env(safe-area-inset-bottom)]">
        <ul className="mx-auto grid max-w-xl grid-cols-6">
          {TABS.map((t) => {
            const active = t.href === "/my" ? pathname === "/my" : pathname.startsWith(t.href);
            const Icon = t.icon;
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  className={cn(
                    "flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium text-slate-500",
                    active && "text-primary-700",
                  )}
                >
                  <Icon className={cn("size-5", active && "stroke-[2.5]")} />
                  {t.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
