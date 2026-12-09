import Link from "next/link";
import { PrintButton } from "@/components/client-bits";
import { requireUser } from "@/server/session";

/** Bare, print-friendly pages: receipts and statements. "Save as PDF" from the print dialog gives the PDF. */
export default async function PrintLayout({ children }: LayoutProps<"/">) {
  await requireUser();
  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="no-print mb-6 flex items-center justify-between">
        <Link className="link text-sm" href="/transactions">Back to transactions</Link>
        <PrintButton />
      </div>
      <div className="rounded-(--radius-card) border border-line bg-surface p-8 print:border-0 print:p-0">{children}</div>
    </main>
  );
}
