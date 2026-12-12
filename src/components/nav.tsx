"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { CopyButton } from "./client-bits";
import { ProfileMenu } from "./profile-menu";
import { Icon } from "./ui";

type NavAccount = { accountNumber: string; accountName: string; bankName: string };

const LINKS = [
  { href: "/dashboard", label: "Dashboard", match: ["/dashboard"] },
  { href: "/transactions", label: "Transactions", match: ["/transactions"] },
  { href: "/wallets", label: "Destination", match: ["/wallets", "/beneficiaries"] },
  { href: "/split", label: "Split Rules", match: ["/split"] },
];

const iconButton = "flex size-10 shrink-0 items-center justify-center rounded-sm border border-line hover:bg-panel";

export function AppNav({
  firstName,
  fullName,
  photo,
  unread,
  verified,
  account,
}: {
  firstName: string;
  fullName: string;
  photo: string | null;
  unread: number;
  verified: boolean;
  account: NavAccount | null;
}) {
  const pathname = usePathname();
  const isActive = (match: string[]) => match.some((href) => pathname === href || pathname.startsWith(`${href}/`));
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
          <ProfileMenu
            firstName={firstName}
            fullName={fullName}
            subtitle={verified ? "Verified" : "Not verified yet"}
            photo={photo}
            profileHref="/settings"
            signOutAction={signOut}
          >
            {account ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted">Account Number:</p>
                    <p className="mt-1 text-[26px] leading-9 tabular-nums">{account.accountNumber}</p>
                  </div>
                  <CopyButton value={`${account.accountName}\n${account.accountNumber}\n${account.bankName}`} label="Copy account details" iconOnly />
                </div>
                <dl className="mt-3 space-y-3 text-sm">
                  <div><dt className="text-xs text-muted">Account Name:</dt><dd className="font-medium">{account.accountName}</dd></div>
                  <div><dt className="text-xs text-muted">Bank Name:</dt><dd className="font-medium">{account.bankName}</dd></div>
                </dl>
              </>
            ) : (
              <p className="text-sm text-muted">
                {verified ? "Your salary account is being set up. Its details will appear here." : "Your salary account number appears here once you are verified."}
              </p>
            )}
          </ProfileMenu>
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
