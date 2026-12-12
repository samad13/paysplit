"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CloseIcon } from "./icons";
import { SignOutDialog } from "./sign-out";
import { Avatar } from "./ui";

/**
 * The name button at the top right and the design's profile card it opens:
 * who is signed in, a few account details, then Log Out (which asks first)
 * and View Profile. Shared by the customer app and the admin console.
 */
export function ProfileMenu({
  firstName,
  fullName,
  subtitle,
  photo,
  profileHref,
  signOutAction,
  children,
}: {
  firstName: string;
  fullName: string;
  subtitle: string;
  photo: string | null;
  profileHref: string;
  signOutAction: () => Promise<void>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const close = () => {
    if (menu.current) menu.current.open = false;
  };

  // Close on navigation...
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);

  // ...and on a click outside it, or Escape.
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <details ref={menu} className="relative">
        <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-sm border border-line px-3 text-sm text-ink hover:bg-panel [&::-webkit-details-marker]:hidden">
          <Avatar name={firstName} src={photo} className="size-[23px] text-[11px]" />
          <span className="max-w-24 truncate">{firstName}</span>
          <span className="sr-only">profile</span>
        </summary>
        <div role="group" aria-label="Your profile" className="absolute right-0 mt-2 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={firstName} src={photo} className="size-12 border-2 border-white text-lg shadow" initialClassName="bg-ink font-medium text-white" />
              <div className="min-w-0">
                <p className="truncate text-xl leading-7">{fullName}</p>
                <p className="text-xs text-muted">{subtitle}</p>
              </div>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="cursor-pointer rounded-full p-1 text-muted hover:bg-panel hover:text-ink">
              <CloseIcon size={20} />
            </button>
          </div>
          <div className="px-6 py-5">{children}</div>
          <div className="grid grid-cols-2 gap-3 border-t border-line px-6 py-5">
            <button
              type="button"
              className="btn btn-secondary h-12 w-full"
              onClick={() => {
                close();
                setSigningOut(true);
              }}
            >
              Log Out
            </button>
            <Link href={profileHref} className="btn btn-primary h-12 w-full" onClick={close}>
              View Profile
            </Link>
          </div>
        </div>
      </details>
      <SignOutDialog action={signOutAction} open={signingOut} onClose={() => setSigningOut(false)} />
    </>
  );
}
