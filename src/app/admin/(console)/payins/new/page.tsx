import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminPayIn } from "@/app/actions/admin";
import { fullName } from "@/components/admin-ui";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { Badge, EmptyState, Notice, PageHeader, Panel, Section, Sheet } from "@/components/ui";
import { parseAdminQuery } from "@/lib/filters";
import { formatMoney, MAX_AMOUNT_MINOR, minorToDecimal, parseAmountToMinor } from "@/lib/money";
import { getAdminUser, previewAdminPayIn } from "@/server/admin";
import { env } from "@/server/env";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Send test pay-in" };

const SKIP_TEXT: Record<string, string> = { insufficient_funds: "Skipped: not enough left", zero_amount: "Skipped: works out to ₦0" };

/**
 * FR-31, step by step: choose an amount, review the user's active rules and
 * what they would do with it, then confirm. Nothing is written until Confirm.
 */
export default async function NewAdminPayInPage({ searchParams }: PageProps<"/admin/payins/new">) {
  await requireAdmin();
  const query = parseAdminQuery(await searchParams);
  if (!query.user) notFound();
  const data = await getAdminUser(query.user);
  if (!data) notFound();
  const { user, account, eligibility } = data;
  const enabled = env().ALLOW_SIMULATED_PAYIN === "true";

  const parsed = query.amount ? parseAmountToMinor(query.amount) : null;
  const amountMinor = parsed && parsed > 0 && parsed <= MAX_AMOUNT_MINOR ? parsed : null;
  const amountError = query.amount && !amountMinor ? "Enter a salary amount, e.g. 600000" : null;
  const preview = eligibility.eligible ? await previewAdminPayIn(user.id, amountMinor ?? 0) : null;

  return (
    <>
      <PageHeader
        title="Send test salary"
        crumbs={[["Dashboard", "/admin"], ["Manage Users", "/admin/users"], [fullName(user), `/admin/users/${user.id}`], ["Pay salary"]]}
        description="A signed test pay-in goes through the same webhook handler the payment provider calls, then the user's split runs exactly as it would for a real salary. No real money moves."
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,24rem)_1fr]">
        <Panel>
          <Section title="Recipient">
            <Sheet className="space-y-1 p-4 text-sm">
              <p className="text-base">{fullName(user)}</p>
              <p className="text-muted">{user.email}</p>
              {account?.accountNumber && <p className="text-muted">{account.bankName} · {account.accountNumber}</p>}
              <p className="pt-2">{eligibility.eligible ? <Badge tone="good">Eligible</Badge> : <Badge tone="bad">Not eligible: {eligibility.reason}</Badge>}</p>
            </Sheet>
          </Section>

          {eligibility.eligible && enabled && (
            <Section title="1. Amount">
              <Sheet className="p-4">
                <form action="/admin/payins/new" className="space-y-3">
                  <input type="hidden" name="user" value={user.id} />
                  <div>
                    <label htmlFor="amount" className="label">Salary amount (₦)</label>
                    <input
                      id="amount"
                      name="amount"
                      inputMode="decimal"
                      defaultValue={amountMinor ? minorToDecimal(amountMinor) : (query.amount ?? "")}
                      placeholder="600000"
                      required
                      aria-invalid={amountError ? true : undefined}
                      aria-describedby={amountError ? "amount-error" : undefined}
                      className="input mt-1.5"
                    />
                    {amountError && <p id="amount-error" className="mt-1 text-xs text-bad">{amountError}</p>}
                  </div>
                  <button className="btn btn-secondary w-full">Preview split</button>
                </form>
              </Sheet>
            </Section>
          )}
        </Panel>

        <Panel>
          {!eligibility.eligible ? (
            <Notice tone="bad" title="This user cannot receive a pay-in" action={<Link className="btn btn-secondary btn-sm" href={`/admin/users/${user.id}`}>View user</Link>}>
              {eligibility.reason}. Only verified users with an active salary account can be paid.
            </Notice>
          ) : !enabled ? (
            <Notice title="Test pay-ins are turned off">Set ALLOW_SIMULATED_PAYIN=true in the environment to send test salaries. Never enable it in production.</Notice>
          ) : (
            <Section title={amountMinor ? `2. Review: ${formatMoney(amountMinor)}` : "2. Active split rules"} tools={<span className="text-xs text-muted">In the order they run</span>}>
              <Sheet>
                {preview!.rules.length === 0 ? (
                  <EmptyState title="No active split rules">The pay-in will be recorded, but no split runs: the whole salary stays in the user&apos;s salary account.</EmptyState>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="table min-w-[640px]">
                      <caption className="sr-only">Active split rules{amountMinor ? " and what each would do" : ""}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Priority</th>
                          <th scope="col">Rule</th>
                          <th scope="col">Destination</th>
                          <th scope="col">Method</th>
                          {amountMinor && <th scope="col">Projected</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {preview!.items.map((item) => (
                          <tr key={item.ruleId}>
                            <td>{item.rule.priority}</td>
                            <td>{item.rule.name}</td>
                            <td>{item.rule.destinationName} <span className="text-xs text-muted">({item.rule.destinationType})</span></td>
                            <td className="tabular-nums">{item.ruleText}</td>
                            {amountMinor && (
                              <td className="tabular-nums">
                                {item.outcome === "allocated" ? formatMoney(item.allocatedMinor) : <span className="text-xs text-muted">{SKIP_TEXT[item.skipReason ?? ""] ?? "Skipped"} ({formatMoney(item.requestedMinor)})</span>}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Sheet>
              {amountMinor && (
                <Sheet className="p-4">
                  <p className="text-sm">
                    Stays in the salary account: <strong className="tabular-nums">{formatMoney(preview!.rules.length ? preview!.remainderMinor : amountMinor)}</strong>
                  </p>
                  <p className="mt-1 text-xs text-muted">A projection with the same engine. The split itself runs on the user&apos;s rules as they are when the pay-in arrives.</p>
                  <ActionForm action={adminPayIn} className="mt-4 flex flex-wrap items-center gap-3">
                    <input type="hidden" name="userId" value={user.id} />
                    <input type="hidden" name="amount" value={minorToDecimal(amountMinor)} />
                    <SubmitButton>Confirm and send {formatMoney(amountMinor, { trim: true })}</SubmitButton>
                    <Link href={`/admin/users/${user.id}`} className="btn btn-secondary">Cancel</Link>
                    <FormMessage />
                  </ActionForm>
                </Sheet>
              )}
            </Section>
          )}
        </Panel>
      </div>
    </>
  );
}
