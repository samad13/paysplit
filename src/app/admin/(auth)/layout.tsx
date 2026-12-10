import Link from "next/link";
import { Icon } from "@/components/ui";

/** Admin sign-in screens: a plain page with header and footer (Figma: Admin Login). */
export default function AdminAuthLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex min-h-dvh flex-col bg-panel p-0 sm:p-4">
      <div className="flex flex-1 flex-col bg-surface">
        <header className="flex h-[60px] items-center border-b border-line px-6 sm:px-7">
          <Link href="/admin/login" className="flex items-center gap-[9px]">
            <Icon name="logo" size={24} />
            <span className="text-sm font-medium text-ink">Paysplit</span>
            <span className="rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white uppercase">Admin</span>
          </Link>
        </header>
        <main id="main" className="flex flex-1 items-center justify-center px-4 py-12">
          <div className="w-full max-w-[410px]">{children}</div>
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-5 text-xs sm:px-7">
          <p className="text-ink">Paysplit {new Date().getFullYear()}</p>
          <p className="text-muted">Sandbox environment. No real money moves.</p>
        </footer>
      </div>
    </div>
  );
}
