import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteRule, runNow, setRuleStatus } from "@/app/actions/split";
import { ActionForm, FormMessage, IconActionButton, SubmitButton } from "@/components/form";
import { PauseIcon, PencilIcon, PlayIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { formatTableDate } from "@/components/transaction-table";
import { EmptyState, FilterTabs, Modal, Notice, PageHeader, Panel, SearchBox, Section, Sheet, StatusBadge } from "@/components/ui";
import { formatCalendarDate, formatDate, nextSalaryDate } from "@/lib/dates";
import { BPS_SCALE, formatBps, formatMoney } from "@/lib/money";
import { getAllocatedThisMonth, getDashboard, getExecutions, getRules } from "@/server/queries";
import { requireUser } from "@/server/session";
import { planSplit } from "@/server/split/allocate";
import { previewSplit } from "@/server/split/execute";
import { loadRuleEditor } from "./rule-editor";
import { RuleForm } from "./rule-form";
import { RuleReview } from "./rule-review";

export const metadata: Metadata = { title: "Split Rules" };

const FILTERS = ["all", "active", "paused", "draft"] as const;
/** Segment colours for the allocation bar, in rule order. "hatch" ones are striped as in the design. */
const SEGMENTS = [
  { color: "#33a7f5" },
  { color: "#3ee6f0" },
  { color: "#171918", hatch: true },
  { color: "#0f4c75" },
  { color: "#1e3a8a" },
  { color: "#5cb9f7", hatch: true },
  { color: "#8a38f5" },
  { color: "#0f9523" },
];
const segmentStyle = (index: number) => {
  const s = SEGMENTS[index % SEGMENTS.length];
  return s.hatch ? { backgroundImage: `repeating-linear-gradient(135deg, ${s.color} 0 5px, ${s.color}cc 5px 8px)` } : { backgroundColor: s.color };
};

export default async function SplitPage({ searchParams }: PageProps<"/split">) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = FILTERS.find((f) => f === query.status) ?? "all";
  const search = typeof query.q === "string" ? query.q.trim().toLowerCase() : "";
  const ruleParam = typeof query.rule === "string" ? query.rule : null;
  const reviewParam = typeof query.review === "string" ? query.review : null;
  const next = typeof query.next === "string" && query.next.startsWith("/") && !query.next.startsWith("//") ? query.next : undefined;

  const [rules, executions, preview, allocated, dashboard, editor] = await Promise.all([
    getRules(user.id),
    getExecutions(user.id, 10),
    previewSplit(user.id),
    getAllocatedThisMonth(user.id),
    getDashboard(user.id),
    ruleParam
      ? loadRuleEditor(user.id, ruleParam, typeof query.wallet === "string" ? `wallet:${query.wallet}` : typeof query.beneficiary === "string" ? `beneficiary:${query.beneficiary}` : "")
      : null,
  ]);
  if (editor?.existingRuleId) redirect(`/split?rule=${editor.existingRuleId}`);

  const verified = user.kycStatus === "approved";
  const shown = rules.filter((rule) => (filter === "all" || rule.status === filter) && (!search || rule.name.toLowerCase().includes(search) || rule.destinationName.toLowerCase().includes(search)));
  const active = rules.filter((r) => r.status === "active");
  const activePercent = active.filter((r) => r.method === "percentage").reduce((sum, r) => sum + r.value, 0);

  // The baseline the bar is drawn against: the salary the user told us, else this month's real salary.
  const baseline = user.expectedSalaryMinor ?? dashboard.month.salaryMinor;
  const plan = baseline > 0 ? planSplit({ salaryMinor: baseline, availableMinor: baseline, rules: active }) : null;
  const planned = plan ? plan.items.filter((i) => i.outcome === "allocated").map((i) => ({ ...i, rule: active.find((r) => r.id === i.ruleId)! })) : [];
  const percentAllocated = plan && baseline > 0 ? Math.round((plan.totalAllocatedMinor / baseline) * 100) : 0;

  const hrefWith = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    if (filter !== "all") next.set("status", filter);
    if (search) next.set("q", search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    const text = next.toString();
    return text ? `/split?${text}` : "/split";
  };
  const closeHref = hrefWith({});

  return (
    <>
      <PageHeader
        title="Split Rules"
        crumbs={[["Dashboard", "/dashboard"], ["Split Rules"]]}
        actions={
          <Link className="btn btn-primary h-12 px-4 font-normal" href={hrefWith({ rule: "new" })} scroll={false}>
            <PlusIcon size={16} /> Add New Rule
          </Link>
        }
      />

      <div className="mb-4 space-y-3 empty:hidden">
        {query.notice === "activated" && <Notice tone="good" title="Rule activated">It will run on your next salary payment.</Notice>}
        {query.notice === "draft" && (
          <Notice title="Saved as a draft" action={<Link className="btn btn-primary btn-sm" href="/verification">Verify identity</Link>}>
            Rules can be activated once your identity is verified.
          </Notice>
        )}
        {activePercent > BPS_SCALE && (
          <Notice tone="bad" title={`Your active percentage rules add up to ${formatBps(activePercent)}`}>
            That is more than your whole salary, so the lowest-priority rules will be skipped every time. Lower a percentage or pause a rule.
          </Notice>
        )}
      </div>

      <Panel>
        {/* Salary baseline and how the active rules divide it */}
        <section aria-labelledby="baseline-heading" className="rounded-md bg-linear-to-b from-brand-tint to-brand-tint/0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="baseline-heading" className="text-xs font-normal text-ink">Monthly Salary Baseline</h2>
              <p className="mt-1 text-[26px] font-medium tabular-nums">{baseline > 0 ? formatMoney(baseline, { trim: true }) : "Not set"}</p>
            </div>
            {plan && (
              <dl className="flex gap-6 text-right">
                <div>
                  <dt className="text-xs text-ink">Total Allocated</dt>
                  <dd className="mt-1 text-base font-medium tabular-nums">{formatMoney(plan.totalAllocatedMinor, { trim: true })}</dd>
                </div>
                <div>
                  <dt className="text-xs text-ink">Spend Account Remainder</dt>
                  <dd className="mt-1 text-base font-medium text-positive tabular-nums">{formatMoney(plan.remainderMinor, { trim: true })}</dd>
                </div>
              </dl>
            )}
          </div>

          {plan ? (
            <>
              <div className="mt-5 flex flex-wrap justify-between gap-2 text-xs">
                <p>
                  Allocation Progress: <strong className="font-medium">{percentAllocated}% of Salary</strong>
                </p>
                <p className="text-muted">{formatMoney(plan.remainderMinor, { trim: true })} unallocated</p>
              </div>
              <div className="mt-2 flex h-3.5 overflow-hidden rounded-sm bg-[#eef0f2]" role="img" aria-label={`${percentAllocated}% of your salary is allocated by your active rules`}>
                {planned.map((item, index) => (
                  <span key={item.ruleId} className="h-full" style={{ width: `${(item.allocatedMinor / baseline) * 100}%`, ...segmentStyle(index) }} title={`${item.rule.destinationName}: ${formatMoney(item.allocatedMinor)}`} />
                ))}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {planned.map((item, index) => (
                  <li key={item.ruleId} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={segmentStyle(index)} />
                    {item.rule.destinationName} <span className="text-muted">{formatMoney(item.allocatedMinor, { trim: true })}</span>
                  </li>
                ))}
                <li className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#d7d7d7]" />
                  Spend Balance
                </li>
              </ul>
              {!user.expectedSalaryMinor && (
                <p className="mt-3 text-xs text-muted">
                  Based on this month&apos;s salary. <Link className="link" href="/settings">Set your usual monthly salary</Link> to plan against it instead.
                </p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-muted">
              Tell us your usual monthly salary to see how your rules divide it. <Link className="link" href="/settings">Add it in Profile &amp; Settings</Link>
            </p>
          )}
        </section>

        <Section
          title="All Salary Rules"
          tools={
            <>
              <SearchBox action="/split" defaultValue={search} keep={{ status: filter === "all" ? undefined : filter }} />
              <FilterTabs
                label="Filter rules"
                items={FILTERS.map((f) => ({ label: f[0].toUpperCase() + f.slice(1), href: f === "all" ? hrefWith({ status: undefined }) : hrefWith({ status: f }), active: filter === f }))}
              />
            </>
          }
          footer={<p className="text-gray-600">Showing {shown.length} of {rules.length} rule{rules.length === 1 ? "" : "s"}{user.salaryDay ? ` · next split expected around ${formatCalendarDate(nextSalaryDate(user.salaryDay))}` : ""}</p>}
        >
          {rules.length === 0 ? (
            <EmptyState title="No rules yet" action={<Link className="btn btn-primary" href={hrefWith({ rule: "new" })} scroll={false}>Create your first rule</Link>}>
              A rule sends a fixed amount or a percentage of every salary to a wallet or a beneficiary.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState title="No rules match" />
          ) : (
            <Sheet className="overflow-x-auto">
              <table className="table min-w-[860px]">
                <caption className="sr-only">Split rules in the order they run</caption>
                <thead>
                  <tr>
                    <th scope="col">Rule Name</th>
                    <th scope="col">Destination</th>
                    <th scope="col">Method</th>
                    <th scope="col">Date Created</th>
                    <th scope="col">Allocated This Month</th>
                    <th scope="col">Status</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((rule) => (
                    <tr key={rule.id}>
                      <td>
                        <Link href={hrefWith({ rule: rule.id })} scroll={false} className="hover:text-brand-500">{rule.name}</Link>
                        <span className="block text-[11px] text-muted">Priority {rule.priority}</span>
                      </td>
                      <td>
                        {rule.destinationName} <span className="text-muted">({rule.destinationType})</span>
                      </td>
                      <td className="tabular-nums">{rule.method === "fixed" ? formatMoney(rule.value, { trim: true }) : formatBps(rule.value)}</td>
                      <td className="whitespace-nowrap">{formatTableDate(rule.createdAt)}</td>
                      <td className="font-medium tabular-nums">{formatMoney(allocated[rule.walletId ?? rule.beneficiaryId ?? ""] ?? 0, { trim: true })}</td>
                      <td>
                        <StatusBadge status={rule.status} />
                        {rule.status === "active" && !verified && <span className="mt-1 block text-[11px] text-amber-800">Runs after verification</span>}
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          {rule.status === "active" ? (
                            <IconActionButton action={setRuleStatus} fields={{ id: rule.id, status: "paused" }} label={`Pause ${rule.name}`}>
                              <PauseIcon size={16} />
                            </IconActionButton>
                          ) : (
                            <Link href={hrefWith({ review: rule.id })} scroll={false} aria-label={`Review and ${rule.status === "draft" ? "activate" : "resume"} ${rule.name}`} className="rounded p-1 text-ink hover:bg-panel">
                              <PlayIcon size={16} />
                            </Link>
                          )}
                          <Link href={hrefWith({ rule: rule.id })} scroll={false} aria-label={`Edit ${rule.name}`} className="rounded p-1 text-ink hover:bg-panel">
                            <PencilIcon size={16} />
                          </Link>
                          <IconActionButton action={deleteRule} fields={{ id: rule.id }} label={`Delete ${rule.name}`} confirm={`Delete the rule "${rule.name}"? Past splits stay in your history.`} tone="danger">
                            <TrashIcon size={16} />
                          </IconActionButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
        </Section>

        <div id="run-now" className="scroll-mt-24">
          <Section title="Run Now">
            <Sheet className="p-4">
              {"blocker" in preview ? (
                <p className="text-sm text-muted">
                  {preview.blocker === "kyc_required" && "Splits can run once your identity is verified."}
                  {preview.blocker === "no_active_rules" && "You have salary waiting, but no active rules. Activate a rule to split it."}
                  {preview.blocker === "nothing_to_split" && "There is no unallocated salary payment to split. Salary that has already been split is never split again."}
                </p>
              ) : (
                <>
                  <p className="text-sm text-muted">
                    A salary payment of <strong className="text-ink">{formatMoney(preview.salaryMinor)}</strong> has not been split. This is what your active rules would do with it:
                  </p>
                  <div className="mt-3 overflow-x-auto">
                    <table className="table">
                      <caption className="sr-only">Expected allocations</caption>
                      <thead>
                        <tr><th scope="col">#</th><th scope="col">Rule</th><th scope="col">Destination</th><th scope="col">Rule value</th><th scope="col" className="text-right">Will receive</th></tr>
                      </thead>
                      <tbody>
                        {preview.items.map((item, index) => (
                          <tr key={item.ruleId}>
                            <td>{index + 1}</td>
                            <td>{item.ruleName}</td>
                            <td>{item.destinationName}</td>
                            <td>{item.rule}</td>
                            <td className="text-right tabular-nums">
                              {item.outcome === "allocated" ? formatMoney(item.allocatedMinor) : <span className="text-amber-800">Skipped: needs {formatMoney(item.requestedMinor)}, only {formatMoney(item.availableBeforeMinor)} left</span>}
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td colSpan={4} className="font-medium">Stays in your salary account</td>
                          <td className="text-right font-medium tabular-nums">{formatMoney(preview.remainderMinor)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <ActionForm action={runNow} className="mt-4 flex flex-wrap items-center gap-3">
                    <input type="hidden" name="payInId" value={preview.payInId} />
                    <SubmitButton className="h-12">Confirm and run split</SubmitButton>
                    <FormMessage />
                  </ActionForm>
                </>
              )}
            </Sheet>
          </Section>
        </div>

        <div id="history" className="-mb-4 scroll-mt-24" />
        <Section title="Split History">
          {executions.length === 0 ? (
            <EmptyState title="No splits have run yet">{user.salaryDay ? "Your salary is still awaited." : "When salary arrives, each split is recorded here."}</EmptyState>
          ) : (
            <Sheet className="overflow-x-auto">
              <table className="table min-w-[640px]">
                <caption className="sr-only">Past split executions</caption>
                <thead>
                  <tr><th scope="col">Date</th><th scope="col">Salary</th><th scope="col">To wallets</th><th scope="col">To beneficiaries</th><th scope="col">Remaining</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {executions.map((execution) => (
                    <tr key={execution.id}>
                      <td className="whitespace-nowrap">
                        <Link className="link" href={`/split/executions/${execution.id}`}>{formatDate(execution.createdAt)}</Link>
                        <span className="block text-[11px] text-muted">{execution.trigger === "auto" ? "Automatic" : "Run now"}</span>
                      </td>
                      <td className="tabular-nums">{formatMoney(execution.salaryMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(execution.toWalletsMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(execution.toBeneficiariesMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(execution.remainingMinor, { trim: true })}</td>
                      <td><StatusBadge status={execution.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
        </Section>
      </Panel>

      {reviewParam &&
        (() => {
          const reviewed = rules.find((r) => r.id === reviewParam);
          if (!reviewed) return <Modal title="Rule not found" closeHref={closeHref} size="sm"><p className="text-center text-sm text-muted">This rule does not exist or was deleted.</p></Modal>;
          if (reviewed.status === "active") return null;
          return <RuleReview rule={reviewed} rules={rules} baselineMinor={baseline} verified={verified} closeHref={closeHref} next={next} />;
        })()}

      {ruleParam &&
        (editor ? (
          <Modal title={editor.draft.id ? "Edit Split Rule" : "Create Split Rule"} description="Configure automatic distribution of incoming funds according to your rules." closeHref={closeHref} size="lg">
            {editor.hasAnyDestination ? (
              <RuleForm rule={editor.draft} destinations={editor.destinations} verified={verified} />
            ) : (
              <EmptyState
                title="Add a destination first"
                action={
                  <>
                    <Link className="btn btn-primary" href="/wallets?new=1">Create a wallet</Link>
                    <Link className="btn btn-secondary" href="/beneficiaries?new=1">Add a beneficiary</Link>
                  </>
                }
              >
                A rule needs somewhere to send money: a wallet (savings) or a beneficiary (another person or business).
              </EmptyState>
            )}
          </Modal>
        ) : (
          <Modal title="Rule not found" closeHref={closeHref} size="sm">
            <p className="text-center text-sm text-muted">This rule does not exist or was deleted.</p>
          </Modal>
        ))}
    </>
  );
}
