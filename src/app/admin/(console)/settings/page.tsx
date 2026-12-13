import type { Metadata } from "next";
import type { ReactNode } from "react";
import { adminChangePassword, adminRemovePhoto, adminSendTestEmail, adminSignOut, adminUploadPhoto, saveAdminProfile } from "@/app/actions/admin";
import { fullName } from "@/components/admin-ui";
import { PhotoUpload } from "@/components/photo-upload";
import { SignOutButton } from "@/components/sign-out";
import { ActionForm, Field, FormMessage, PasswordField, SubmitButton } from "@/components/form";
import { Avatar, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { photoUrl } from "@/server/photos";
import { getPasswordUpdatedAt } from "@/server/queries";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Admin settings" };

function Group({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5 rounded-xl bg-panel p-2">
      <h2 id={id} className="px-2 pt-2 text-base font-normal">{title}</h2>
      <div className="rounded-md border border-line bg-surface p-3 sm:p-4">{children}</div>
    </section>
  );
}

/** FR-33: the admin's own name, phone and password, plus an email delivery check. */
export default async function AdminSettingsPage() {
  const admin = await requireAdmin();
  const passwordUpdatedAt = await getPasswordUpdatedAt(admin);
  return (
    <>
      <PageHeader title="Setting" crumbs={[["Dashboard", "/admin"], ["Setting"]]} />
      <div className="grid gap-3 rounded-2xl border border-line bg-surface p-2 sm:p-3 lg:grid-cols-[minmax(0,20rem)_1fr]">
        <section aria-label="Your admin profile" className="self-start rounded-xl bg-linear-to-b from-brand-tint to-panel p-4">
          <div className="flex items-center gap-3 border-b border-line pb-4">
            <Avatar name={admin.firstName || admin.email} src={photoUrl(admin)} className="size-14 border-2 border-white text-lg shadow" initialClassName="bg-ink font-medium text-white" />
            <div className="min-w-0">
              <p className="truncate text-xl">{fullName(admin)}</p>
              <p className="text-xs text-muted">Admin</p>
            </div>
          </div>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2"><dt className="text-muted">Account ID:</dt><dd className="truncate">{admin.email}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt className="text-muted">Created:</dt><dd>{formatDate(admin.createdAt)}</dd></div>
          </dl>
          <PhotoUpload hasPhoto={admin.photoUpdatedAt !== null} uploadAction={adminUploadPhoto} removeAction={adminRemovePhoto} />
          <SignOutButton action={adminSignOut} className="btn btn-outline h-11 w-full">Sign Out</SignOutButton>
        </section>

        <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel/40 p-2">
          <Group title="Personal details" id="personal">
            <ActionForm action={saveAdminProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="First name" name="firstName" defaultValue={admin.firstName} required autoComplete="given-name" />
                <Field label="Last name" name="lastName" defaultValue={admin.lastName} required autoComplete="family-name" />
                <Field label="Email address" name="email" defaultValue={admin.email} readOnly disabled hint="Your sign-in email. Ask the platform team to change it." />
                <Field label="Phone Number" name="phone" type="tel" defaultValue={admin.phone ?? ""} autoComplete="tel" placeholder="+234 801 234 5678" />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <FormMessage />
                <SubmitButton variant="outline" className="h-10">Save details</SubmitButton>
              </div>
            </ActionForm>
          </Group>

          <Group title="Security" id="security">
            <p className="text-sm">Password</p>
            <p className="text-xs text-muted">Last updated {formatDate(passwordUpdatedAt)}</p>
            <p className="mb-4 text-xs text-muted">Use at least 8 characters with upper and lower case letters and a number.</p>
            <ActionForm action={adminChangePassword} className="space-y-4" resetOnSuccess>
              <PasswordField label="Current Password" name="currentPassword" autoComplete="current-password" placeholder="Enter current password" required />
              <div className="grid gap-4 sm:grid-cols-2">
                <PasswordField label="New Password" name="password" autoComplete="new-password" placeholder="Enter new password" required />
                <PasswordField label="Confirm New Password" name="confirmPassword" autoComplete="new-password" placeholder="Re-enter new password" required />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <SubmitButton variant="outline" className="h-10">Change password</SubmitButton>
                <FormMessage />
              </div>
            </ActionForm>
          </Group>

          <Group title="Email delivery" id="email">
            <p className="mb-4 text-xs text-muted">Send a test message through PaySplit&apos;s email settings (SMTP). If it fails, you&apos;ll see the mail server&apos;s exact error.</p>
            <ActionForm action={adminSendTestEmail} className="space-y-4">
              <Field label="Send to" name="to" type="email" defaultValue={admin.email} autoComplete="email" placeholder="name@example.com" required />
              <div className="flex flex-wrap items-center gap-3">
                <SubmitButton variant="outline" className="h-10">Send test email</SubmitButton>
                <FormMessage />
              </div>
            </ActionForm>
          </Group>
        </div>
      </div>
    </>
  );
}
