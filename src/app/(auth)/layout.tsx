import Link from "next/link";
import { CloseIcon } from "@/components/icons";
import { Landing } from "@/components/landing";
import { Icon } from "@/components/ui";

/** Auth pages are dialogs over the blurred landing page, as in the design. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <div className="pointer-events-none fixed inset-0 overflow-hidden blur-[3px]">
        <Landing inert />
      </div>
      <div className="fixed inset-0 z-10 overflow-y-auto bg-black/40">
        <div className="flex min-h-full items-center justify-center px-4 py-10">
          <main className="relative w-full max-w-[420px] overflow-hidden rounded-xl bg-surface shadow-2xl">
            <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-[radial-gradient(120%_100%_at_50%_0%,#eef0f2_0%,#f7f8f9_45%,transparent_75%)]" />
            <Link href="/" aria-label="Close" className="absolute top-4 right-4 z-10 rounded-full p-1 text-muted hover:bg-panel hover:text-ink">
              <CloseIcon size={18} />
            </Link>
            <div className="relative px-5 pt-8 pb-6 sm:px-6">
              <div className="mb-3 flex justify-center">
                <Icon name="logo" size={30} />
              </div>
              {children}
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
