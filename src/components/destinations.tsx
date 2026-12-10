import Link from "next/link";
import { accentOf, categoryIcon } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import type { SplitRule } from "@/server/db/schema";
import { describeRule } from "./rule-summary";
import { RefreshIcon } from "./icons";
import { Icon, StatusBadge } from "./ui";

/** The solid square with the category icon, in the wallet's accent colour. */
export function WalletTile({ accent, category, size = 39 }: { accent: string; category: string; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-[6px]" style={{ backgroundColor: accentOf(accent).solid, width: size, height: size }}>
      <Icon name={categoryIcon(category)} size={Math.round(size * 0.7)} />
    </span>
  );
}

/** Tint behind a wallet card: accent colour fading to white. */
export const walletTint = (accent: string) => ({ backgroundImage: `linear-gradient(to bottom, ${accentOf(accent).tint}, #ffffff)` });

/** "Wallets | Beneficiary" switch at the top of the Destinations pages. */
export function DestinationTabs({ current }: { current: "wallets" | "beneficiaries" }) {
  const tab = (key: typeof current, label: string) => (
    <Link
      href={`/${key}`}
      aria-current={current === key ? "page" : undefined}
      className={`flex h-full items-center rounded-[10px] px-3 text-sm whitespace-nowrap ${current === key ? "bg-surface text-black shadow-[0_0_1px_#00000040]" : "text-muted hover:bg-surface/60"}`}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Destinations" className="flex h-10 items-center rounded-sm border border-line bg-[#e4e4e445] p-0.5">
      {tab("wallets", "Wallets")}
      {tab("beneficiaries", "Beneficiary")}
    </nav>
  );
}

/** "Linked Rule" card on wallet and beneficiary pages. */
export function LinkedRuleCard({ rule, createHref }: { rule: SplitRule | null; createHref: string }) {
  return (
    <section aria-labelledby="linked-rule" className="flex flex-col gap-2.5 rounded-xl border border-line bg-panel p-2">
      <h2 id="linked-rule" className="px-3 pt-2 text-base font-normal">Linked Rule</h2>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface p-4">
        {rule ? (
          <>
            <div>
              <p className="text-xs text-muted">Allocation Method &amp; Value</p>
              <p className="mt-1 font-medium">{describeRule(rule)}</p>
              <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                {rule.name} · priority {rule.priority} <StatusBadge status={rule.status} />
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-muted">Last Modified: {formatDate(rule.updatedAt)}</span>
              <Link className="btn btn-outline btn-sm" href={`/split?rule=${rule.id}`}>
                <RefreshIcon size={14} /> Reconfigure Rule
              </Link>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">No rule yet, so nothing is sent here automatically.</p>
            <Link className="btn btn-primary btn-sm" href={createHref}>Create split rule</Link>
          </>
        )}
      </div>
    </section>
  );
}
