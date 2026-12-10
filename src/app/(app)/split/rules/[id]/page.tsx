import { redirect } from "next/navigation";

/** Old address of the rule editor; the editor is now a dialog on the Split Rules page. */
export default async function RulePage({ params, searchParams }: PageProps<"/split/rules/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const next = new URLSearchParams({ rule: id });
  if (typeof query.wallet === "string") next.set("wallet", query.wallet);
  if (typeof query.beneficiary === "string") next.set("beneficiary", query.beneficiary);
  redirect(`/split?${next}`);
}
