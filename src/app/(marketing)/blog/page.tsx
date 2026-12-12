import type { Metadata } from "next";
import Link from "next/link";
import { MarketingShell } from "@/components/landing";

export const metadata: Metadata = { title: "Blog" };

/** The landing page's Blog link: there are no articles yet. */
export default function BlogPage() {
  return (
    <MarketingShell active="blog">
      <main className="relative mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 pb-24 text-center sm:px-9">
        <span className="rounded-full px-3 py-1 text-xs text-brand-300 ring-1 ring-brand-300/40">Blog</span>
        <h1 className="mt-6 font-display text-[40px] leading-[1.1] font-normal tracking-tight sm:text-[52px]">Articles are coming soon</h1>
        <p className="mt-5 max-w-md text-base text-white/70">
          We&apos;re writing guides on planning your salary, saving towards your goals and getting the most out of PaySplit. Check back soon.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="btn btn-primary h-12 px-5 font-normal">Create a free account</Link>
          <Link href="/" className="flex h-12 items-center rounded-sm px-5 text-sm ring-1 ring-white/20 hover:bg-white/10">Back to home</Link>
        </div>
      </main>
    </MarketingShell>
  );
}
