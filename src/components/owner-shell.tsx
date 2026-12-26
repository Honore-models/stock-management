"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity, BarChart3, Beef, Boxes, CalendarCheck, LayoutDashboard, LogOut, Menu, Package,
  Receipt, Settings, Users, Wallet, Wine, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandMark } from "@/components/brand";
import { signOut } from "@/app/actions/auth";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number; tone?: "bar" | "butchery" };

export function OwnerShell({
  children,
  ownerName,
  businessName,
  counts,
}: {
  children: React.ReactNode;
  ownerName: string;
  businessName: string;
  counts: { sessions: number; payments: number };
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  // Close the mobile menu when the route changes
  const [lastPath, setLastPath] = React.useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const groups: { title?: string; items: NavItem[] }[] = [
    { items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
    {
      title: "Departments",
      items: [
        { href: "/bar", label: "Bar", icon: Wine, tone: "bar" },
        { href: "/butchery", label: "Butchery", icon: Beef, tone: "butchery" },
      ],
    },
    {
      title: "Daily operations",
      items: [
        { href: "/sessions", label: "Daily sessions", icon: CalendarCheck, badge: counts.sessions },
        { href: "/payments", label: "Payments", icon: Wallet, badge: counts.payments },
        { href: "/expenses", label: "Expenses", icon: Receipt },
      ],
    },
    {
      title: "Stock",
      items: [
        { href: "/products", label: "Products", icon: Package },
        { href: "/inventory", label: "Inventory", icon: Boxes },
      ],
    },
    {
      title: "Management",
      items: [
        { href: "/reports", label: "Reports", icon: BarChart3 },
        { href: "/employees", label: "Employees", icon: Users },
        { href: "/activity", label: "Activity log", icon: Activity },
        { href: "/settings", label: "Settings", icon: Settings },
      ],
    },
  ];

  const nav = (
    <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
      {groups.map((g, i) => (
        <div key={i}>
          {g.title ? (
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary-300">{g.title}</p>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {g.items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-primary-100 hover:bg-white/10 hover:text-white",
                      active && "bg-white/15 text-white",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-4",
                        item.tone === "bar" && "text-bar-500",
                        item.tone === "butchery" && "text-butchery-100",
                      )}
                    />
                    <span className="flex-1">{item.label}</span>
                    {item.badge ? (
                      <span className="rounded-full bg-bar-500 px-2 py-0.5 text-[11px] font-bold text-white">{item.badge}</span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 p-3">
      <p className="truncate px-3 text-sm font-medium text-white">{ownerName}</p>
      <p className="px-3 text-xs text-primary-300">Owner</p>
      <form action={signOut}>
        <button className="mt-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-primary-100 hover:bg-white/10 hover:text-white">
          <LogOut className="size-4" /> Sign out
        </button>
      </form>
    </div>
  );

  return (
    <div className="min-h-dvh lg:flex">
      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-primary-900 lg:flex">
        <div className="border-b border-white/10 px-5 py-4">
          <BrandMark inverted name={businessName} />
        </div>
        {nav}
        {footer}
      </aside>

      {/* Mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between bg-primary-900 px-4 py-3 lg:hidden">
        <BrandMark inverted name={businessName} />
        <button
          onClick={() => setOpen(true)}
          className="rounded-lg p-2 text-white hover:bg-white/10"
          aria-label="Open menu"
        >
          <Menu className="size-6" />
        </button>
      </header>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-primary-900 shadow-xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <BrandMark inverted name={businessName} />
              <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-white" aria-label="Close menu">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      ) : null}

      <main className="print-full mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
