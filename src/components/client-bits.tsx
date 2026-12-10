"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CopyIcon, EyeIcon, EyeOffIcon } from "./icons";

export function CopyButton({ value, label, iconOnly = false }: { value: string; label: string; iconOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  if (iconOnly) {
    return (
      <button type="button" onClick={copy} aria-label={copied ? "Copied" : label} title={copied ? "Copied" : label} className="cursor-pointer rounded p-1 text-ink hover:bg-panel">
        <CopyIcon size={16} />
        <span aria-live="polite" className="sr-only">{copied ? "Copied" : ""}</span>
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}

export function PrintButton({ children = "Print or save as PDF" }: { children?: string }) {
  return (
    <button type="button" className="btn btn-primary no-print" onClick={() => window.print()}>
      {children}
    </button>
  );
}

/** Masked by default; the user chooses to reveal. */
/** A sensitive value, masked until the user asks to see it. */
export function Reveal({ masked, value, label, className = "" }: { masked: string; value: string; label: string; className?: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`tabular-nums ${className}`}>
        {shown ? value : <span aria-label={`${label}, hidden. Ends in ${value.slice(-4)}`}>{masked}</span>}
      </span>
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-pressed={shown}
        aria-label={shown ? `Hide ${label}` : `Show ${label}`}
        className="rounded p-1 text-muted hover:bg-panel hover:text-ink"
      >
        {shown ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
      </button>
    </span>
  );
}

/** Escape closes a URL-driven dialog by going to its close link. */
export function CloseOnEscape({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push(href, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [href, router]);
  return null;
}
