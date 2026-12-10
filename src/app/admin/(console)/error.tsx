"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert" className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="text-lg">This page could not be loaded</h1>
      <p className="mt-2 text-sm text-muted">
        Something went wrong while fetching your data. Your money and records are not affected. You can try again; if it keeps happening, come back in a few minutes.
      </p>
      <button className="btn btn-primary mt-4" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
