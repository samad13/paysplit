import Link from "next/link";
import type { ComponentType } from "react";
import { saveIncome } from "@/app/actions/account";
import { createWallet } from "@/app/actions/destinations";
import { BeneficiaryForm } from "@/app/(app)/beneficiaries/beneficiary-form";
import { loadRuleEditor } from "@/app/(app)/split/rule-editor";
import { RuleForm } from "@/app/(app)/split/rule-form";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { CheckIcon, IncomeIcon, RulesIcon, ShieldIcon, UsersIcon, WalletIcon } from "@/components/icons";
import { IncomeFields } from "@/components/income-fields";
import { Modal, ModalActions } from "@/components/ui";
import { WalletFields } from "@/components/wallet-fields";
import { listBanks } from "@/server/banks";
import type { Profile } from "@/server/db/schema";
import { log } from "@/server/support";

export const SETUP_STEPS = ["income", "wallets", "recipients", "rules"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

const STEP_INFO: Record<SetupStep, { label: string; detail: string; Icon: ComponentType<{ size?: number }> }> = {
  income: { label: "Income", detail: "Salary info", Icon: IncomeIcon },
  wallets: { label: "Wallets", detail: "Savings Pocket", Icon: WalletIcon },
  recipients: { label: "Recipients", detail: "Beneficiary", Icon: UsersIcon },
  rules: { label: "Rules", detail: "Split Strategy", Icon: RulesIcon },
};

const stepHref = (step: SetupStep) => `/dashboard?setup=${step}`;

function Stepper({ current }: { current: SetupStep }) {
  const index = SETUP_STEPS.indexOf(current);
  return (
    <ol className="mb-6 grid grid-cols-4" aria-label="Setup steps">
      {SETUP_STEPS.map((step, i) => {
        const { label, detail, Icon } = STEP_INFO[step];
        const reached = i <= index;
        return (
          <li key={step} className="relative flex flex-col items-center text-center" aria-current={i === index ? "step" : undefined}>
            {i > 0 && <span aria-hidden className={`absolute top-4 right-1/2 h-px w-full ${reached ? "bg-brand-500" : "bg-line"}`} />}
            <Link
              href={stepHref(step)}
              scroll={false}
              className={`relative flex size-8 items-center justify-center rounded-md ${reached ? "bg-brand-50 text-brand-500 ring-1 ring-brand-200" : "bg-panel text-muted ring-1 ring-line"}`}
            >
              {i < index ? <CheckIcon size={14} /> : <Icon size={16} />}
              <span className="sr-only">{label}</span>
            </Link>
            <span className={`mt-1.5 text-xs ${reached ? "text-ink" : "text-muted"}`}>{label}</span>
            <span className="text-[10px] text-muted">{detail}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Configure your Salary Partitions": the four-step setup checklist, one dialog per step. */
export async function SetupChecklist({ step, user, walletCount, beneficiaryCount }: { step: SetupStep; user: Profile; walletCount: number; beneficiaryCount: number }) {
  const verified = user.kycStatus === "approved";

  let body;
  if (step === "income") {
    body = (
      <>
        <h3 className="mb-3 text-sm font-medium">Salary Income Source</h3>
        <ActionForm action={saveIncome}>
          <input type="hidden" name="returnTo" value={stepHref("wallets")} />
          <IncomeFields employer={user.employer} expectedSalaryMinor={user.expectedSalaryMinor} salaryDay={user.salaryDay} />
          <div className="mt-3"><FormMessage /></div>
          <ModalActions>
            <Link href={stepHref("wallets")} scroll={false} className="btn btn-secondary">Skip</Link>
            <SubmitButton>Next</SubmitButton>
          </ModalActions>
        </ActionForm>
      </>
    );
  } else if (step === "wallets") {
    body = (
      <>
        <h3 className="mb-1 text-sm font-medium">Create First Wallet</h3>
        {walletCount > 0 && <p className="mb-3 text-xs text-muted">You already have {walletCount} wallet{walletCount === 1 ? "" : "s"}. Add another or skip ahead.</p>}
        <ActionForm action={createWallet} className="mt-3">
          <input type="hidden" name="returnTo" value={stepHref("recipients")} />
          <WalletFields />
          <div className="mt-3"><FormMessage /></div>
          <ModalActions>
            <Link href={walletCount > 0 ? stepHref("recipients") : stepHref("income")} scroll={false} className="btn btn-secondary">{walletCount > 0 ? "Skip" : "Go Back"}</Link>
            <SubmitButton name="intent" value="save">Next</SubmitButton>
          </ModalActions>
        </ActionForm>
      </>
    );
  } else if (step === "recipients") {
    const banks = await listBanks().catch((error) => {
      log("warn", "banks.unavailable", { error: String(error) });
      return null;
    });
    body = (
      <>
        <h3 className="mb-1 text-sm font-medium">Create First Recipient/Beneficiary</h3>
        {beneficiaryCount > 0 && <p className="mb-3 text-xs text-muted">You already have {beneficiaryCount} beneficiar{beneficiaryCount === 1 ? "y" : "ies"}. Add another or skip ahead.</p>}
        {!verified && <p className="mb-3 text-xs text-muted">Optional: rules can also send money to your own wallets only.</p>}
        {banks ? (
          <div className="mt-3">
            <BeneficiaryForm
              banks={banks}
              returnTo={stepHref("rules")}
              actions={
                <ModalActions>
                  <Link href={stepHref("rules")} scroll={false} className="btn btn-secondary">Skip</Link>
                  <SubmitButton name="intent" value="save">Next</SubmitButton>
                </ModalActions>
              }
            />
          </div>
        ) : (
          <>
            <p role="alert" className="text-sm text-muted">We could not load the list of banks right now. You can add beneficiaries later.</p>
            <ModalActions>
              <Link href={stepHref("wallets")} scroll={false} className="btn btn-secondary">Go Back</Link>
              <Link href={stepHref("rules")} scroll={false} className="btn btn-primary">Next</Link>
            </ModalActions>
          </>
        )}
      </>
    );
  } else {
    const editor = await loadRuleEditor(user.id, "new", "");
    body = (
      <>
        <h3 className="mb-3 text-sm font-medium">Create First Split Rule</h3>
        {editor?.hasAnyDestination ? (
          <RuleForm rule={editor.draft} destinations={editor.destinations} verified={verified} returnTo="/dashboard" submitLabel={verified ? "Review Rule & Finish Setup" : "Complete Setup & Launch Dashboard"} showDraft={!verified} />
        ) : (
          <>
            <p className="text-sm text-muted">A rule needs somewhere to send money. Create a wallet or add a beneficiary first.</p>
            <ModalActions>
              <Link href={stepHref("wallets")} scroll={false} className="btn btn-secondary">Create a wallet</Link>
              <Link href="/dashboard" className="btn btn-primary">Finish later</Link>
            </ModalActions>
          </>
        )}
      </>
    );
  }

  return (
    <Modal title="Configure your Salary Partitions" description="Complete 4 steps to activate automated payroll distribution." closeHref="/dashboard" size="lg">
      <Stepper current={step} />
      {body}
    </Modal>
  );
}

/** Shown once after the email link is confirmed. */
export function WelcomeDialog({ firstName, verified }: { firstName: string; verified: boolean }) {
  const cards = [
    { href: "/verification", title: "Profile & Identity Verification", body: "Confirm who you are with your BVN or NIN and a quick selfie.", Icon: ShieldIcon, done: verified },
    { href: stepHref("income"), title: "Setup Checklist", body: "Add your salary, wallets, beneficiaries and your first split rule.", Icon: RulesIcon, done: false },
  ];
  return (
    <Modal title={`Welcome to PaySplit, ${firstName || "there"}`} description="Two quick steps and your salary splits itself every payday." closeHref="/dashboard" size="md">
      <ul className="grid gap-3 sm:grid-cols-2">
        {cards.map(({ href, title, body, Icon, done }) => (
          <li key={title}>
            <Link href={href} className="flex h-full flex-col gap-2 rounded-md border border-line bg-linear-to-b from-brand-tint to-white p-4 hover:border-brand-300">
              <span className="flex size-9 items-center justify-center rounded-md bg-white text-brand-500 ring-1 ring-brand-100">
                {done ? <CheckIcon size={16} /> : <Icon size={18} />}
              </span>
              <span className="text-sm font-medium">{title}</span>
              <span className="text-xs text-muted">{done ? "Done" : body}</span>
            </Link>
          </li>
        ))}
      </ul>
      <ModalActions>
        <Link href="/dashboard" className="btn btn-secondary">Go to Dashboard</Link>
        <Link href={verified ? stepHref("income") : "/verification"} className="btn btn-primary">{verified ? "Continue to Setup" : "Continue to KYC"}</Link>
      </ModalActions>
    </Modal>
  );
}
