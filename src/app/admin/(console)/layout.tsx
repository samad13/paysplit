import { AdminNav } from "@/components/admin-nav";
import { formatDate } from "@/lib/dates";
import { photoUrl } from "@/server/photos";
import { requireAdmin } from "@/server/session";

/**
 * The admin console. The role is checked here and again in every page and
 * action (a layout alone is not a security boundary: it does not re-run on
 * client navigation, and actions do not pass through it).
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <AdminNav
        firstName={admin.firstName || admin.email.split("@")[0]}
        fullName={`${admin.firstName} ${admin.lastName}`.trim() || admin.email}
        email={admin.email}
        since={formatDate(admin.createdAt)}
        photo={photoUrl(admin)}
      />
      <main id="main" className="mx-auto w-full max-w-360 px-4 py-6 sm:px-9">
        {children}
      </main>
    </>
  );
}
