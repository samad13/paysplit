"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A sign-out button that asks first ("Sign out of Paysplit?"), as in the
 * design. `action` is the server action that ends the session.
 */
export function SignOutButton({ action, className, children = "Sign out" }: { action: () => Promise<void>; className: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <SignOutDialog action={action} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SignOutDialog({ action, open, onClose }: { action: () => Promise<void>; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose(); // a click on the backdrop
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-[400px] overflow-hidden rounded-xl bg-surface p-0 text-left text-ink shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[2px]"
    >
      <div className="px-6 pt-6 pb-5">
        <h2 id={titleId} className="text-lg font-medium">Sign out of Paysplit?</h2>
        <p className="mt-1 text-sm text-muted">If you sign out you&apos;ll need to sign in again to access your account.</p>
      </div>
      <form action={action} onSubmit={() => setPending(true)} className="grid grid-cols-2 gap-3 border-t border-line px-6 py-5">
        <button type="button" className="btn btn-secondary h-12 w-full" onClick={onClose} autoFocus>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary h-12 w-full" disabled={pending} aria-busy={pending}>
          {pending ? "Signing out..." : "Sign out"}
        </button>
      </form>
    </dialog>
  );
}
