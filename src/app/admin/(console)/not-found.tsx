import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="text-lg">Not found</h1>
      <p className="mt-2 text-sm text-muted">This record does not exist.</p>
      <Link className="btn btn-primary mt-4" href="/admin">
        Back to overview
      </Link>
    </div>
  );
}
