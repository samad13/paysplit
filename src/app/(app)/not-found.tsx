import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="text-lg">Not found</h1>
      <p className="mt-2 text-sm text-muted">This item does not exist, or it does not belong to your account.</p>
      <Link className="btn btn-primary mt-4" href="/dashboard">
        Back to dashboard
      </Link>
    </div>
  );
}
