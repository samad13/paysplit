import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Forbidden" };

/** Shown with HTTP 403 when a signed-in customer reaches the admin console. */
export default function Forbidden() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4">
      <div className="card w-full max-w-md text-center">
        <p className="text-sm font-medium text-muted">403</p>
        <h1 className="mt-1 text-lg">You do not have access to this page</h1>
        <p className="mt-2 text-sm text-muted">This area is for PaySplit administrators. Your account and money are not affected.</p>
        <Link className="btn btn-primary mt-4" href="/dashboard">Back to your dashboard</Link>
      </div>
    </main>
  );
}
