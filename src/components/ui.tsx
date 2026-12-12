import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_LABELS } from "@/lib/constants";
import { CloseOnEscape } from "./client-bits";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "./icons";

/** A decorative icon exported from the Figma file (public/figma). Pair it with visible text or an aria-label. */
export function Icon({ name, size, className }: { name: string; size: number; className?: string }) {
  return <Image src={`/figma/${name}.svg`} alt="" width={size} height={size} className={className} unoptimized />;
}

type Crumb = [label: string, href?: string];

/** Page title with a breadcrumb under it ("Dashboard / Split Rules") and actions on the right. */
export function PageHeader({ title, crumbs, description, actions }: { title: string; crumbs?: Crumb[]; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-normal text-ink">{title}</h1>
        {crumbs && (
          <nav aria-label="Breadcrumb" className="mt-1.5 text-xs">
            <ol className="flex flex-wrap items-center gap-1.5">
              {crumbs.map(([label, href], index) => (
                <li key={label} className="flex items-center gap-1.5">
                  {index > 0 && <span aria-hidden className="text-gray-400">/</span>}
                  {href ? (
                    <Link href={href} className="text-brand-500 hover:underline">{label}</Link>
                  ) : (
                    <span aria-current="page" className="text-muted">{label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        {description && <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** The large white frame that holds a page's content. */
export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-4 rounded-2xl border border-line bg-surface p-2 sm:p-3 ${className}`}>{children}</div>;
}

/** A grey section inside a Panel: a heading row with tools, then white content. */
export function Section({
  title,
  tools,
  footer,
  children,
  className = "",
  headingLevel = "h2",
}: {
  title: ReactNode;
  tools?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <section className={`flex min-w-0 flex-col gap-2.5 rounded-xl border border-line bg-panel p-2 ${className}`}>
      <div className="flex min-h-10 flex-wrap items-center gap-3 px-3 pt-1">
        <Heading className="flex-1 text-base font-normal whitespace-nowrap text-ink">{title}</Heading>
        {tools}
      </div>
      {children}
      {footer && <div className="flex flex-wrap items-center justify-between gap-3 px-2.5 py-1.5 text-sm">{footer}</div>}
    </section>
  );
}

/** White inner block of a Section. */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-md border border-line bg-surface ${className}`}>{children}</div>;
}

/** Segmented filter of links, as in the design ("All | Active | Paused"). */
export function FilterTabs({ label, items }: { label: string; items: { label: string; href: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex h-10 items-center rounded-sm border border-line bg-[#e4e4e445] p-0.5">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          scroll={false}
          aria-current={item.active ? "true" : undefined}
          className={`flex h-full items-center rounded-[10px] px-2.5 text-sm whitespace-nowrap text-black ${item.active ? "bg-surface shadow-[0_0_1px_#00000040]" : "hover:bg-surface/60"}`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** A GET search field that keeps the page's other query parameters. */
export function SearchBox({ action, defaultValue, keep = {}, label = "Search", className = "w-40" }: { action: string; defaultValue?: string; keep?: Record<string, string | undefined>; label?: string; className?: string }) {
  return (
    <form action={action} role="search" className={`flex h-10 items-center gap-2.5 rounded-sm border border-line bg-surface/40 px-3 focus-within:border-brand-500 ${className}`}>
      <Icon name="search-normal" size={18} />
      {Object.entries(keep).map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
      <label className="sr-only" htmlFor={`search-${action}`}>{label}</label>
      <input id={`search-${action}`} name="q" type="search" defaultValue={defaultValue} placeholder="Search" className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-[#60635f]" />
    </form>
  );
}

/** Badge colours from the Figma "Color Tokens" (Interaction on Background). */
const BADGE_TONES = {
  good: "bg-good-bg text-good",
  warn: "bg-amber-50 text-amber-800",
  bad: "bg-bad-bg text-bad",
  neutral: "bg-panel text-muted",
} as const;

const STATUS_TONE: Record<string, keyof typeof BADGE_TONES> = {
  success: "good",
  successful: "good",
  active: "good",
  approved: "good",
  pending: "warn",
  retrying: "warn",
  partially_completed: "warn",
  in_progress: "warn",
  pending_review: "warn",
  action_required: "warn",
  draft: "neutral",
  paused: "neutral",
  failed: "bad",
  rejected: "bad",
  reversed: "bad",
};

export function Badge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-md px-1.5 py-1 text-xs leading-[1.4] font-medium whitespace-nowrap ${BADGE_TONES[tone]}`}>{children}</span>;
}

/** Status is always shown as text, never by colour alone. */
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"}>{STATUS_LABELS[status] ?? status}</Badge>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-line bg-surface px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

const TONES = {
  good: "bg-good-bg text-[#2f5d39] ring-[#cfe3d4]",
  warn: "bg-amber-50 text-amber-900 ring-amber-200",
  bad: "bg-bad-bg text-[#7d2f2f] ring-[#ecd2d2]",
  neutral: "bg-brand-50 text-brand-800 ring-brand-150",
} as const;

export function Notice({ tone = "warn", title, children, action }: { tone?: keyof typeof TONES; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 rounded-sm px-4 py-3 ring-1 ring-inset ${TONES[tone]}`}>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title}</p>
        {children && <p className="mt-0.5 text-sm">{children}</p>}
      </div>
      {action}
    </div>
  );
}

/** Blue-tinted figure card used on the dashboard and detail pages. */
export function MetricCard({ href, title, value, footer, children }: { href?: string; title: string; value: ReactNode; footer?: ReactNode; children?: ReactNode }) {
  const body = (
    <>
      <span className="flex items-center justify-between text-sm text-ink">
        {title}
        {href && <Icon name="arrow-right" size={16} />}
      </span>
      <span className="mt-auto pt-6 text-[26px] leading-9 font-semibold text-ink tabular-nums">{value}</span>
      {children}
      {footer && <span className="flex items-center justify-between gap-2 text-xs text-muted">{footer}</span>}
    </>
  );
  const className = "flex min-h-[150px] flex-col gap-1 rounded-md bg-linear-to-b from-brand-tint to-brand-tint/0 p-4";
  return href ? <Link href={href} className={`${className} hover:from-brand-100`}>{body}</Link> : <div className={className}>{body}</div>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return <MetricCard title={label} value={value} footer={hint && <span>{hint}</span>} />;
}

export function DetailList({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-line text-sm">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-start justify-between gap-4 py-3">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right font-medium wrap-break-word">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Dark track with a blue-grey fill and a round thumb, as in the wallet cards. */
export function ProgressBar({ value, max, label, showLabel = true }: { value: number; max: number; label: string; showLabel?: boolean }) {
  const percent = max > 0 ? Math.min(100, Math.floor((value / max) * 100)) : 0;
  return (
    <div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-3 rounded-full bg-[#eef0f2]">
        <div className="h-full rounded-full bg-[repeating-linear-gradient(135deg,#171918_0_6px,#2b2d2c_6px_9px)]" style={{ width: `${percent}%` }} />
        <span aria-hidden className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-surface shadow" style={{ left: `${Math.max(percent, 4)}%` }} />
      </div>
      {showLabel && <p className="mt-1 text-xs text-muted">{percent}% of target</p>}
    </div>
  );
}

/** "‹ 1 2 3 4 5 … 10 ›", current page in a black circle. */
export function Pagination({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (page: number) => string }) {
  if (pages <= 1) return null;
  const numbers = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1) : [...new Set([1, 2, 3, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  const arrow = "flex size-7 items-center justify-center rounded-full text-ink hover:bg-panel";
  return (
    <nav aria-label="Pagination" className="flex items-center gap-1 text-xs">
      {page > 1 ? (
        <Link className={arrow} href={hrefFor(page - 1)} aria-label="Previous page"><ChevronLeftIcon size={14} /></Link>
      ) : (
        <span className={`${arrow} text-gray-300`}><ChevronLeftIcon size={14} /></span>
      )}
      {numbers.map((n, i) => (
        <span key={n} className="flex items-center gap-1">
          {i > 0 && n - numbers[i - 1] > 1 && <span className="px-1 text-muted">…</span>}
          <Link
            href={hrefFor(n)}
            aria-current={n === page ? "page" : undefined}
            className={`flex size-7 items-center justify-center rounded-full ${n === page ? "bg-black font-medium text-white" : "text-ink hover:bg-panel"}`}
          >
            {n}
          </Link>
        </span>
      ))}
      {page < pages ? (
        <Link className={arrow} href={hrefFor(page + 1)} aria-label="Next page"><ChevronRightIcon size={14} /></Link>
      ) : (
        <span className={`${arrow} text-gray-300`}><ChevronRightIcon size={14} /></span>
      )}
    </nav>
  );
}

/**
 * A centred dialog over the page, opened by URL (e.g. ?new=1) so it works
 * without JavaScript and survives a reload. Closing is a link back.
 */
export function Modal({ title, description, closeHref, children, size = "md" }: { title: string; description?: ReactNode; closeHref: string; children: ReactNode; size?: "sm" | "md" | "lg" }) {
  const width = { sm: "max-w-[440px]", md: "max-w-[560px]", lg: "max-w-[680px]" }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 px-4 py-10 backdrop-blur-[2px] sm:items-center">
      <CloseOnEscape href={closeHref} />
      <div role="dialog" aria-modal="true" aria-labelledby="modal-title" className={`relative w-full ${width} overflow-hidden rounded-xl bg-surface shadow-2xl`}>
        <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-[radial-gradient(120%_100%_at_50%_0%,#eef0f2_0%,#f7f8f9_45%,transparent_75%)]" />
        <Link href={closeHref} scroll={false} aria-label="Close" className="absolute top-4 right-4 z-10 rounded-full p-1 text-muted hover:bg-panel hover:text-ink">
          <CloseIcon size={18} />
        </Link>
        <div className="relative px-5 pt-7 pb-5 sm:px-6">
          <h2 id="modal-title" className="text-center text-lg font-medium text-ink">{title}</h2>
          {description && <p className="mt-1 text-center text-xs text-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** The bottom row of a modal form: divider, then buttons side by side. */
export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="-mx-5 mt-6 grid grid-flow-col gap-3 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6 [&>*]:w-full">{children}</div>;
}

/** A panel that slides in from the right (transaction details). */
export function Drawer({ title, closeHref, children, footer }: { title: string; closeHref: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]">
      <CloseOnEscape href={closeHref} />
      <Link href={closeHref} scroll={false} aria-hidden tabIndex={-1} className="flex-1" />
      <div role="dialog" aria-modal="true" aria-labelledby="drawer-title" className="flex h-full w-full max-w-[400px] flex-col bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="drawer-title" className="text-base font-medium">{title}</h2>
          <Link href={closeHref} scroll={false} aria-label="Close" className="rounded-full p-1 text-muted hover:bg-panel hover:text-ink">
            <CloseIcon size={18} />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-line px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * The user's profile photo, or their initial on a coloured circle when there
 * is none. Decorative: the name is always shown beside it.
 */
export function Avatar({ name, src, className = "", initialClassName = "bg-brand-500 text-white" }: { name: string; src: string | null; className?: string; initialClassName?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- a private, per-user image behind a session check; next/image's optimiser would fetch it without the user's cookie
    return <img src={src} alt="" aria-hidden className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${initialClassName} ${className}`}>
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
