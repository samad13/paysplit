"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOut } from "@/app/actions/auth";
import { Icon } from "./ui";

const LINKS = [
  { href: "/dashboard", label: "Dashboard", match: ["/dashboard"] },
  { href: "/transactions", label: "Transactions", match: ["/transactions"] },
  { href: "/wallets", label: "Destination", match: ["/wallets", "/beneficiaries"] },
  { href: "/split", label: "Split Rules", match: ["/split"] },
];

const iconButton = "flex size-10 shrink-0 items-center justify-center rounded-sm border border-line hover:bg-panel";

export function AppNav({ firstName, unread }: { firstName: string; unread: number }) {
  const pathname = usePathname();
  const isActive = (match: string[]) => match.some((href) => pathname === href || pathname.startsWith(`${href}/`));
  const menu = useRef<HTMLDetailsElement>(null);

  // Close the profile menu when the user navigates.
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex h-[63px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-9">
        <Link href="/dashboard" className="flex shrink-0 items-center gap-[9px] lg:w-[216px]">
          <Icon name="logo" size={30} />
          <span className="text-base font-medium text-ink">Paysplit</span>
        </Link>

        <nav aria-label="Main" className="hidden h-full items-end md:flex">
          {LINKS.map((link) => {
            const active = isActive(link.match);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full items-center border-b-4 px-3 pt-1 text-sm whitespace-nowrap text-ink ${
                  active ? "border-brand-500 font-semibold" : "border-transparent hover:border-line"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center justify-end gap-3 lg:w-[216px]">
          <Link href="/transactions" className={iconButton} aria-label="Search transactions">
            <Icon name="search" size={20} />
          </Link>
          <Link href="/notifications" className={`${iconButton} relative`} aria-label={`Notifications, ${unread} unread`}>
            <Icon name="notification" size={20} />
            {unread > 0 && <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-accent-red ring-2 ring-surface" />}
          </Link>
          <details ref={menu} className="relative">
            <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-sm border border-line px-3 text-sm text-ink hover:bg-panel [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="flex size-[23px] items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">
                {(firstName[0] ?? "?").toUpperCase()}
              </span>
              <span className="max-w-24 truncate">{firstName}</span>
              <span className="sr-only">account menu</span>
            </summary>
            <div className="absolute right-0 mt-2 w-48 overflow-hidden rounded-sm border border-line bg-surface py-1 text-sm shadow-lg">
              <Link href="/settings" className="block px-4 py-2 hover:bg-panel">Profile &amp; settings</Link>
              <Link href="/verification" className="block px-4 py-2 hover:bg-panel">Verification</Link>
              <Link href="/beneficiaries" className="block px-4 py-2 hover:bg-panel">Beneficiaries</Link>
              <form action={signOut} className="border-t border-line">
                <button className="block w-full cursor-pointer px-4 py-2 text-left hover:bg-panel">Sign out</button>
              </form>
            </div>
          </details>
        </div>
      </div>

      {/* Small screens: the same tabs, scrollable, under the bar. */}
      <nav aria-label="Main" className="flex overflow-x-auto border-t border-line px-2 md:hidden">
        {LINKS.map((link) => {
          const active = isActive(link.match);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`border-b-4 px-3 py-3 text-sm whitespace-nowrap ${active ? "border-brand-500 font-semibold" : "border-transparent"}`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
