"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminSignOut } from "@/app/actions/admin";
import { ProfileMenu } from "./profile-menu";
import { Icon } from "./ui";

const LINKS = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/users", label: "Manage Users" },
  { href: "/admin/transactions", label: "Salary Payments" },
  { href: "/admin/payins", label: "Pay-in Runs" },
  { href: "/admin/settings", label: "Settings" },
];

/** The admin console's top bar, laid out like the customer one (Figma: Admin Dashboard). */
export function AdminNav({ firstName, fullName, email, since, photo }: { firstName: string; fullName: string; email: string; since: string; photo: string | null }) {
  const pathname = usePathname();
  const isActive = (link: (typeof LINKS)[number]) => (link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(`${link.href}/`));
  const tab = (active: boolean, mobile = false) =>
    mobile
      ? `border-b-4 px-3 py-3 text-sm whitespace-nowrap ${active ? "border-brand-500 font-semibold" : "border-transparent"}`
      : `flex h-full items-center border-b-4 px-3 pt-1 text-sm whitespace-nowrap text-ink ${active ? "border-brand-500 font-semibold" : "border-transparent hover:border-line"}`;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex h-[63px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-9">
        <Link href="/admin" className="flex shrink-0 items-center gap-[9px] lg:w-[216px]">
          <Icon name="logo" size={30} />
          <span className="text-base font-medium text-ink">Paysplit</span>
          <span className="rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">Admin</span>
        </Link>

        <nav aria-label="Admin" className="hidden h-full items-end lg:flex">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} aria-current={isActive(link) ? "page" : undefined} className={tab(isActive(link))}>
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center justify-end gap-3 lg:w-[216px]">
          <Link href="/admin/users" className="flex size-10 shrink-0 items-center justify-center rounded-sm border border-line hover:bg-panel" aria-label="Search users">
            <Icon name="search" size={20} />
          </Link>
          <ProfileMenu firstName={firstName} fullName={fullName} subtitle="Admin" photo={photo} profileHref="/admin/settings" signOutAction={adminSignOut}>
            <dl className="space-y-3 text-sm">
              <div><dt className="text-xs text-muted">Email:</dt><dd className="truncate font-medium">{email}</dd></div>
              <div><dt className="text-xs text-muted">Admin since:</dt><dd className="font-medium">{since}</dd></div>
            </dl>
          </ProfileMenu>
        </div>
      </div>

      <nav aria-label="Admin" className="flex overflow-x-auto border-t border-line px-2 lg:hidden">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} aria-current={isActive(link) ? "page" : undefined} className={tab(isActive(link), true)}>
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
