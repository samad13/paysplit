import Link from "next/link";
import type { Eligibility } from "@/server/admin";
import type { Profile } from "@/server/db/schema";
import { STATUS_LABELS } from "@/lib/constants";
import { Badge, StatusBadge } from "./ui";

export const fullName = (user: Pick<Profile, "firstName" | "lastName" | "email">) => `${user.firstName} ${user.lastName}`.trim() || user.email.split("@")[0];

/** Name over email, as in the design's Employee column. */
export function UserCell({ user, href }: { user: Pick<Profile, "id" | "firstName" | "lastName" | "email">; href?: string }) {
  const name = <span className="block max-w-48 truncate text-sm text-ink">{fullName(user)}</span>;
  return (
    <span className="block min-w-0">
      {href ? <Link href={href} className="hover:underline">{name}</Link> : name}
      <span className="block max-w-48 truncate text-xs text-muted">{user.email}</span>
    </span>
  );
}

/** "Verified" in green, or the KYC state in words. */
export function KycCell({ status }: { status: Profile["kycStatus"] }) {
  if (status === "approved") {
    return (
      <span className="block">
        <span className="block text-sm text-positive">Verified</span>
        <span className="block text-xs text-muted">ID + selfie match</span>
      </span>
    );
  }
  return <span className="block text-sm text-muted">{STATUS_LABELS[status] ?? status}</span>;
}

const RESULT: Record<string, { tone: "good" | "warn" | "bad"; label: string }> = {
  split: { tone: "good", label: "Split ran" },
  no_split: { tone: "warn", label: "No split" },
  failed: { tone: "bad", label: "Failed" },
};

export function RunResultBadge({ result }: { result: string }) {
  const r = RESULT[result] ?? { tone: "bad" as const, label: result };
  return <Badge tone={r.tone}>{r.label}</Badge>;
}

/** "Pay salary" for eligible users; otherwise the reason, so the admin knows why not. */
export function PayAction({ userId, eligibility, allowed }: { userId: string; eligibility: Eligibility; allowed: boolean }) {
  if (!eligibility.eligible) return <span className="text-xs text-muted">{eligibility.reason}</span>;
  if (!allowed) return <span className="text-xs text-muted">Test pay-ins off</span>;
  return (
    <Link href={`/admin/payins/new?user=${userId}`} className="btn btn-primary btn-sm whitespace-nowrap">
      Pay salary
    </Link>
  );
}

export function ExecutionStatus({ status }: { status: string | null }) {
  return status ? <StatusBadge status={status} /> : <Badge tone="neutral">Not split</Badge>;
}
