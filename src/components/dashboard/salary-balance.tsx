"use client";

import { useState } from "react";
import { CopyButton } from "@/components/client-bits";
import { Icon } from "@/components/ui";

type Account = { accountNumber: string; accountName: string; bankName: string };

/** The big balance, with an eye toggle to hide it, and the account details on request. */
export function SalaryBalance({ amount, account, note }: { amount: string; account: Account | null; note?: string }) {
  const [hidden, setHidden] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="flex min-w-0 flex-col justify-end gap-[13px] pt-6 lg:h-[168px] lg:w-[428px] lg:shrink-0">
      <p className="text-base text-ink">Salary Account Balance</p>
      <div className="flex items-center gap-3">
        <p className="font-display text-[40px] leading-none font-bold tracking-tight text-ink tabular-nums sm:text-[50px]">
          {hidden ? "₦ ••••••" : amount}
        </p>
        <button
          type="button"
          onClick={() => setHidden(!hidden)}
          aria-pressed={hidden}
          aria-label={hidden ? "Show balance" : "Hide balance"}
          className="shrink-0 cursor-pointer rounded-full"
        >
          <Icon name="eye" size={34} />
        </button>
      </div>
      {account ? (
        <div className="relative">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-muted">
              *****{account.accountNumber.slice(-4)} {account.accountName}
            </span>
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              aria-expanded={showDetails}
              className="cursor-pointer font-medium text-brand-500 underline"
            >
              {showDetails ? "Hide Account Details" : "View Account Details"}
            </button>
          </p>
          {showDetails && (
            <div className="absolute top-full left-0 z-10 mt-2 w-80 rounded-sm border border-line bg-surface p-4 text-sm shadow-lg">
              <p className="text-xs text-muted">Pay your salary into</p>
              <p className="mt-1 text-xl font-semibold tracking-wider tabular-nums">{account.accountNumber}</p>
              <p className="text-muted">
                {account.bankName} · {account.accountName}
              </p>
              <div className="mt-3 flex gap-2">
                <CopyButton value={account.accountNumber} label="Copy number" />
                <CopyButton value={`${account.accountName}\n${account.accountNumber}\n${account.bankName}`} label="Copy all" />
              </div>
            </div>
          )}
        </div>
      ) : (
        note && <p className="text-sm text-muted">{note}</p>
      )}
    </div>
  );
}
