import Link from "next/link";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-10">
      <Link href="/" className="mb-6 text-xl font-bold tracking-tight text-brand-700">
        PaySplit
      </Link>
      <div className="card p-6">{children}</div>
      <p className="mt-4 text-center text-xs text-muted">Sandbox environment. No real money moves.</p>
    </main>
  );
}
