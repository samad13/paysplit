import { NextResponse, type NextRequest } from "next/server";
import { statementPeriod } from "@/lib/filters";
import { getStatementRows } from "@/server/queries";
import { currentUser } from "@/server/session";
import { statementCsv } from "@/server/statement";

/** CSV statement for a period (defaults to the current month). */
export async function GET(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const period = statementPeriod(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await getStatementRows(user.id, period.fromDate, period.toDate);
  return new NextResponse(statementCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="paysplit-statement-${period.from}-to-${period.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
