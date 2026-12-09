import { AppNav } from "@/components/nav";
import { getUnreadCount } from "@/server/queries";
import { requireUser } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const unread = await getUnreadCount(user.id);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <AppNav name={`${user.firstName} ${user.lastName}`.trim() || user.email} unread={unread} />
      <main id="main" className="mx-auto w-full max-w-5xl px-4 py-8 lg:ml-60 lg:px-10">
        {children}
      </main>
    </>
  );
}
