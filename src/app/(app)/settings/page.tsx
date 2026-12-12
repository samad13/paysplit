import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { deleteProfilePhoto, saveIncome, saveNotifications, saveProfile, uploadProfilePhoto } from "@/app/actions/account";
import { changePassword, signOut } from "@/app/actions/auth";
import { CopyButton } from "@/components/client-bits";
import { WalletTile, walletTint } from "@/components/destinations";
import { ActionForm, Field, FormMessage, PasswordField, SubmitButton } from "@/components/form";
import { ChevronRightIcon, ShieldIcon } from "@/components/icons";
import { IncomeFields } from "@/components/income-fields";
import { PhotoUpload } from "@/components/photo-upload";
import { SignOutButton } from "@/components/sign-out";
import { Avatar, Modal, ModalActions, PageHeader, StatusBadge } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { photoUrl } from "@/server/photos";
import { getCollectionAccount, getPasswordUpdatedAt, getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Profile & Setting" };

/** Grey group with a title, holding a white card: the layout of every block on this page. */
function Group({ title, id, children, className = "" }: { title: string; id: string; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={`flex flex-col gap-2.5 rounded-xl bg-panel p-2 ${className}`}>
      <h2 id={id} className="px-2 pt-2 text-base font-normal">{title}</h2>
      {children}
    </section>
  );
}
const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`rounded-md border border-line bg-surface p-3 sm:p-4 ${className}`}>{children}</div>;

/** A switch-styled checkbox. */
function Toggle({ name, label, defaultChecked, disabled }: { name?: string; label: string; defaultChecked?: boolean; disabled?: boolean }) {
  return (
    <label className={`flex items-center justify-between gap-4 py-2 text-sm ${disabled ? "text-muted" : "cursor-pointer"}`}>
      <span>{label}</span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} disabled={disabled} className="peer sr-only" />
        <span className="h-5 w-9 rounded-full bg-[#e4e4e4] transition-colors peer-checked:bg-brand-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 peer-disabled:opacity-60" />
        <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const user = await requireUser();
  const query = await searchParams;
  const [account, wallets, passwordUpdatedAt] = await Promise.all([getCollectionAccount(user.id), getWallets(user.id), getPasswordUpdatedAt(user)]);
  const verified = user.kycStatus === "approved";
  const fullName = `${user.firstName} ${user.lastName}`.trim() || user.email;
  const accountId = `PS${user.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const memberSince = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "Africa/Lagos" }).format(user.createdAt);
  const localPhone = user.phone?.replace(/^\+234/, "") ?? "";

  return (
    <>
      <PageHeader title="Profile & Setting" crumbs={[["Dashboard", "/dashboard"], ["Profile & Setting"]]} />

      <div className="grid gap-3 rounded-2xl border border-line bg-surface p-2 sm:p-3 lg:grid-cols-[minmax(0,20rem)_1fr]">
        {/* Left column */}
        <div className="flex flex-col gap-3">
          <section aria-label="Your profile" className="rounded-xl bg-linear-to-b from-brand-tint to-panel p-4">
            <div className="flex items-center gap-3">
              <Avatar name={user.firstName || user.email} src={photoUrl(user)} className="size-14 border-2 border-white text-lg shadow" initialClassName="bg-ink font-medium text-white" />
              <div className="min-w-0">
                <p className="truncate text-xl">{fullName}</p>
                <Link href="/verification" aria-label={`Verification: ${user.kycStatus.replace("_", " ")}. ${verified ? "View" : "Complete"} verification`} className="inline-block rounded-full hover:opacity-80">
                  <StatusBadge status={user.kycStatus} />
                </Link>
              </div>
            </div>
            <dl className="mt-5 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Account ID:</dt>
                <dd className="flex items-center gap-1.5">{accountId} <CopyButton value={accountId} label="Copy account ID" iconOnly /></dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Member since:</dt>
                <dd>{memberSince}</dd>
              </div>
            </dl>
            <PhotoUpload hasPhoto={user.photoUpdatedAt !== null} uploadAction={uploadProfilePhoto} removeAction={deleteProfilePhoto} />
            {!verified && (
              <Link className="btn btn-outline h-11 w-full" href="/verification">
                <ShieldIcon size={16} /> Complete verification
              </Link>
            )}
          </section>

          <Group title="Account Details" id="account-details">
            <Card>
              {account?.status === "active" && account.accountNumber ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] text-muted">Account Number:</p>
                      <p className="mt-1 text-[26px] leading-9 tabular-nums">{account.accountNumber}</p>
                    </div>
                    <CopyButton value={`${account.accountName}\n${account.accountNumber}\n${account.bankName}`} label="Copy account details" iconOnly />
                  </div>
                  <dl className="mt-3 space-y-3 text-sm">
                    <div><dt className="text-[11px] text-muted">Account Name:</dt><dd className="font-medium">{account.accountName}</dd></div>
                    <div><dt className="text-[11px] text-muted">Bank Name:</dt><dd className="font-medium">{account.bankName}</dd></div>
                  </dl>
                </>
              ) : (
                <p className="text-sm text-muted">{verified ? "Your salary account is being set up. Check your dashboard." : "Your dedicated salary account appears here after identity verification."}</p>
              )}
            </Card>
          </Group>

          <Group title="Wallets" id="wallets">
            {wallets.length === 0 ? (
              <Card><p className="text-sm text-muted">No wallets yet. <Link className="link" href="/wallets?new=1">Create one</Link></p></Card>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {wallets.map((wallet) => (
                  <li key={wallet.id}>
                    <Link href={`/wallets/${wallet.id}`} className="flex items-center gap-2.5 rounded-md p-2.5 hover:brightness-[0.98]" style={walletTint(wallet.accentColor)}>
                      <WalletTile accent={wallet.accentColor} category={wallet.category} size={30} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{wallet.name}</span>
                        <span className="block text-[11px] text-muted">{wallet.category}</span>
                      </span>
                      <span className="text-sm tabular-nums">{formatMoney(wallet.balanceMinor, { trim: true })}</span>
                      <ChevronRightIcon size={16} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Group>

          <Group title="Here to help" id="help">
            <Card className="space-y-3 text-sm">
              <p className="text-xs text-muted">Download everything we hold about you, or sign out of this device.</p>
              <div className="flex flex-wrap gap-2">
                <a className="btn btn-secondary btn-sm" href="/api/export">Download my data</a>
                <SignOutButton action={signOut} className="btn btn-secondary btn-sm" />
              </div>
            </Card>
          </Group>
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel/40 p-2">
          <Group title="Personal details" id="personal">
            <Card>
              <ActionForm action={saveProfile} className="space-y-4">
                <input type="hidden" name="country" value={user.country ?? "NG"} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="First name" name="firstName" defaultValue={user.firstName} readOnly={verified} required autoComplete="given-name" />
                  <Field label="Last name" name="lastName" defaultValue={user.lastName} readOnly={verified} required autoComplete="family-name" />
                  <Field label="Email address" name="email" defaultValue={user.email} readOnly disabled />
                  <div>
                    <label htmlFor="phone" className="label">Phone Number</label>
                    <div className="mt-1.5 flex min-h-12 items-stretch overflow-hidden rounded-sm border border-line focus-within:border-brand-500">
                      <span className="flex items-center border-r border-line px-3 text-sm">+234</span>
                      <input id="phone" name="phone" type="tel" defaultValue={localPhone} autoComplete="tel-national" placeholder="801 234 5678" required className="w-full min-w-0 px-3 text-sm outline-none" />
                    </div>
                  </div>
                </div>
                {verified && <p className="hint">Your name matches your verified ID and can no longer be changed here.</p>}
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <FormMessage />
                  <SubmitButton variant="outline" className="h-10">Save details</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          </Group>

          <Group title="Salary Income Source" id="income">
            <Card>
              <ActionForm action={saveIncome} className="space-y-4">
                <IncomeFields employer={user.employer} expectedSalaryMinor={user.expectedSalaryMinor} salaryDay={user.salaryDay} />
                <p className="hint">Used for reminders and to plan your rules. Splits always use the salary that actually arrives.</p>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <FormMessage />
                  <SubmitButton variant="outline" className="h-10">Save income</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          </Group>

          <Group title="Notifications" id="notifications">
            <Card>
              <p className="mb-2 inline-flex rounded-sm bg-panel p-0.5 text-xs">
                <span className="rounded-[10px] bg-brand-50 px-2.5 py-1.5 text-brand-600">Email Notifications</span>
              </p>
              <ActionForm action={saveNotifications}>
                <div className="divide-y divide-line">
                  <Toggle name="notifyEmail" label="Salary received, completed splits, receipts and reminders" defaultChecked={user.notifyEmail} />
                  <Toggle label="Security alerts (always on)" defaultChecked disabled />
                  <Toggle label="Verification results (always on)" defaultChecked disabled />
                  <Toggle label="Failed transfer alerts (always on)" defaultChecked disabled />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-end gap-3">
                  <FormMessage />
                  <SubmitButton variant="outline" className="h-10">Save notifications</SubmitButton>
                </div>
              </ActionForm>
            </Card>
          </Group>

          <Group title="Security" id="security">
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm">Password</p>
                <p className="text-xs text-muted">Last updated {formatDate(passwordUpdatedAt)}</p>
              </div>
              <Link className="btn btn-outline h-10 text-sm" href="/settings?password=1" scroll={false}>Change password</Link>
            </Card>
          </Group>
        </div>
      </div>

      {query.password === "1" && (
        <Modal title="Change password" closeHref="/settings" size="sm">
          <ActionForm action={changePassword} className="space-y-4" resetOnSuccess>
            <PasswordField label="Current password" name="currentPassword" autoComplete="current-password" required />
            <PasswordField label="New password" name="password" autoComplete="new-password" required hint="At least 8 characters, with an uppercase letter, a lowercase letter and a number." />
            <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" required />
            <p className="hint">Forgot it? Sign out and use &quot;Forgot password&quot; on the sign-in page.</p>
            <FormMessage />
            <ModalActions>
              <Link href="/settings" scroll={false} className="btn btn-secondary">Close</Link>
              <SubmitButton>Change password</SubmitButton>
            </ModalActions>
          </ActionForm>
        </Modal>
      )}
    </>
  );
}
