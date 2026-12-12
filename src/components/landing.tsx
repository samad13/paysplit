import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./ui";

const NAV = [
  { href: "/#how", label: "About PaySplit", key: "about" },
  { href: "/blog", label: "Blog", key: "blog" },
  { href: "/contact", label: "Contact", key: "contact" },
] as const;

/**
 * The dark background and top bar shared by the public pages: the landing
 * hero, Blog and Contact.
 */
export function MarketingShell({ children, inert = false, active }: { children: ReactNode; inert?: boolean; active?: (typeof NAV)[number]["key"] }) {
  return (
    <div
      inert={inert}
      aria-hidden={inert || undefined}
      className="relative flex min-h-screen flex-col overflow-hidden text-white"
      style={{
        backgroundImage:
          "radial-gradient(700px 500px at 18% 75%, rgb(51 167 245 / 0.28), transparent 70%), radial-gradient(600px 420px at 80% 105%, rgb(51 167 245 / 0.18), transparent 70%), linear-gradient(180deg, #05080c, #0c1219 60%, #121212)",
      }}
    >
      <header className="relative z-10 mx-auto flex w-full max-w-360 flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-9">
        <Link href="/" className="flex items-center gap-2 text-base font-medium">
          <Icon name="logo" size={22} />
          Paysplit
        </Link>
        <nav aria-label="Main" className="order-last flex w-full justify-center gap-8 text-sm text-white/80 md:order-none md:w-auto">
          {NAV.map((link) => (
            <Link key={link.key} href={link.href} aria-current={active === link.key ? "page" : undefined} className={active === link.key ? "text-white" : "hover:text-white"}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/login" className="flex items-center gap-1 hover:text-brand-300">
            Login <span aria-hidden>→</span>
          </Link>
          <Link href="/signup" className="btn btn-primary h-10 px-4 font-normal">
            Get Started <span aria-hidden>→</span>
          </Link>
        </div>
      </header>
      {children}
    </div>
  );
}

/**
 * The public landing hero. The sign-in and sign-up dialogs are drawn over it,
 * so it is also rendered (inert and blurred) behind every auth page.
 */
export function Landing({ inert = false }: { inert?: boolean }) {
  // Behind an auth dialog the dialog is the page's main landmark, not this.
  const Main = inert ? "div" : "main";
  return (
    <MarketingShell inert={inert}>
      <Main className="relative mx-auto grid w-full max-w-360 flex-1 items-center gap-10 px-4 pb-16 sm:px-9 lg:grid-cols-[minmax(0,32rem)_1fr]">
        <div className="pt-10 lg:pt-0">
          <h1 className="font-display text-[44px] leading-[1.05] font-normal tracking-tight sm:text-[60px]">
            We automate salary partitions that ignite financial clarity.
          </h1>
          <p id="how" className="mt-6 max-w-md text-base text-white/70">
            Get a dedicated salary account, set your rules once, and every payday PaySplit moves money into your savings wallets and pays the people you support.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className="btn btn-primary h-12 px-5 font-normal">Create a free account</Link>
            <Link href="/login" className="flex h-12 items-center rounded-sm px-5 text-sm ring-1 ring-white/20 hover:bg-white/10">I have an account</Link>
          </div>
        </div>

        {/* Laptop mockup with a real dashboard render */}
        <div className="relative mx-auto w-full max-w-190 lg:translate-x-10" aria-hidden>
          <div className="rounded-t-[18px] border border-white/15 bg-[#0b0d10] p-2.5 shadow-[0_40px_120px_-20px_rgb(51_167_245/0.35)]">
            <div className="relative aspect-16/10 overflow-hidden rounded-lg bg-white">
              <Image src="/landing/dashboard.png" alt="" fill sizes="(min-width: 1024px) 760px, 100vw" className="object-cover object-top" priority={!inert} unoptimized />
            </div>
          </div>
          <div className="mx-auto h-3.5 w-[108%] translate-x-[-3.7%] rounded-b-[14px] bg-linear-to-b from-[#3a3d42] to-[#16181b]" />
          <div className="mx-auto h-1.5 w-1/4 rounded-b-md bg-[#0d0e10]" />
        </div>
      </Main>
    </MarketingShell>
  );
}
