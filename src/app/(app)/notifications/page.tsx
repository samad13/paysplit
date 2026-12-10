import type { Metadata } from "next";
import Link from "next/link";
import { markNotificationsRead } from "@/app/actions/account";
import { ActionButton } from "@/components/form";
import { EmptyState, PageHeader, Panel, Section, Sheet } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { getNotifications } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const notifications = await getNotifications(user.id);
  const unread = notifications.some((n) => !n.readAt);

  return (
    <>
      <PageHeader
        title="Notifications"
        crumbs={[["Dashboard", "/dashboard"], ["Notifications"]]}
        actions={
          unread ? (
            <ActionButton action={markNotificationsRead} small={false}>
              Mark all as read
            </ActionButton>
          ) : undefined
        }
      />
      <Panel>
        <Section title="Salary received, splits, transfers and security alerts">
          {notifications.length === 0 ? (
            <EmptyState title="Nothing yet">
              You will be told here, and by email, when salary arrives, a split
              completes or a transfer fails.
            </EmptyState>
          ) : (
            <Sheet>
              <ul className="divide-y divide-line">
                {notifications.map((n) => (
                  <li key={n.id} className="flex gap-3 px-5 py-3">
                    <span
                      aria-hidden
                      className={`mt-2 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent-red"}`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {!n.readAt && <span className="sr-only">Unread: </span>}
                        {n.link ? (
                          <Link className="link" href={n.link}>
                            {n.title}
                          </Link>
                        ) : (
                          n.title
                        )}
                      </p>
                      <p className="text-sm text-muted">{n.body}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatDateTime(n.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Sheet>
          )}
        </Section>
      </Panel>
    </>
  );
}
