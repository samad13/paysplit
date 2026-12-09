import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { ledgerIntegrity } from "@/server/ledger";

/**
 * Liveness plus the ledger's own integrity check: every journal balances and
 * the provider float equals everything owed to users. Exposes no user data.
 */
export async function GET() {
  try {
    const ledger = await ledgerIntegrity(db());
    return NextResponse.json({ status: ledger.ok ? "ok" : "ledger_mismatch", ledgerBalanced: ledger.ok }, { status: ledger.ok ? 200 : 500 });
  } catch {
    return NextResponse.json({ status: "database_unreachable" }, { status: 503 });
  }
}
