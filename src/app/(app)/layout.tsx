import { AppNav } from "@/components/nav";
import { photoUrl } from "@/server/photos";
import { getCollectionAccount, getUnreadCount } from "@/server/queries";
import { requireUser } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [unread, account] = await Promise.all([getUnreadCount(user.id), getCollectionAccount(user.id)]);
  const navAccount =
    account?.status === "active" && account.accountNumber
      ? { accountNumber: account.accountNumber, accountName: account.accountName ?? "", bankName: account.bankName ?? "" }
      : null;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <AppNav
        firstName={user.firstName || user.email.split("@")[0]}
        fullName={`${user.firstName} ${user.lastName}`.trim() || user.email}
        photo={photoUrl(user)}
        unread={unread}
        verified={user.kycStatus === "approved"}
        account={navAccount}
      />
      <main id="main" className="mx-auto w-full max-w-360 px-4 py-6 sm:px-9 has-data-full-bleed:max-w-none has-data-full-bleed:p-0">
        {children}
      </main>
    </>
  );
}
