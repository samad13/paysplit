import { NextResponse } from "next/server";
import { getBeneficiaries, getExecutions, getRules, getTransactions, getWallets } from "@/server/queries";
import { currentUser } from "@/server/session";

/** Everything PaySplit holds about the signed-in user, as JSON. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [wallets, beneficiaries, rules, executions, transactions] = await Promise.all([
    getWallets(user.id),
    getBeneficiaries(user.id),
    getRules(user.id),
    getExecutions(user.id, 1000),
    getTransactions(user.id, {}, 1, 5000),
  ]);
  const body = {
    exportedAt: new Date().toISOString(),
    amountsIn: "kobo (1/100 NGN)",
    profile: user,
    wallets: wallets.map((wallet) => ({ ...wallet, rule: undefined })),
    beneficiaries: beneficiaries.map((beneficiary) => ({ ...beneficiary, rule: undefined, recipientCode: undefined })),
    rules,
    executions,
    transactions: transactions.rows,
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="paysplit-data.json"', "Cache-Control": "no-store" },
  });
}
