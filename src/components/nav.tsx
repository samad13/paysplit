"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/actions/auth";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/split", label: "Split" },
  { href: "/wallets", label: "Wallets" },
  { href: "/beneficiaries", label: "Beneficiaries" },
  { href: "/transactions", label: "Transactions" },
  { href: "/settings", label: "Settings" },
];

export function AppNav({ name, unread }: { name: string; unread: number }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="no-print border-b border-line bg-surface lg:fixed lg:inset-y-0 lg:w-60 lg:border-r lg:border-b-0">
      <div className="flex h-full flex-col gap-4 px-4 py-4">
        <div className="flex items-center justify-between">
          <Link href="/dashboard" className="text-xl font-bold tracking-tight text-brand-700">
            PaySplit
          </Link>
          <Link href="/notifications" className="btn btn-secondary btn-sm" aria-label={`Notifications, ${unread} unread`}>
            Alerts
            {unread > 0 && <span className="rounded-full bg-brand-700 px-1.5 text-[11px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
          </Link>
        </div>

        <nav aria-label="Main" className="-mx-1 flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap ${
                isActive(link.href) ? "bg-brand-50 text-brand-900" : "text-muted hover:bg-canvas hover:text-ink"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden lg:mt-auto lg:block">
          <p className="truncate text-sm font-medium">{name}</p>
          <form action={signOut}>
            <button className="link mt-1 cursor-pointer text-sm">Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
