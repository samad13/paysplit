import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { env } from "@/server/env";
import { runScheduledJobs } from "@/server/scheduler";
import { log } from "@/server/support";

export const maxDuration = 60;

/** Called by Vercel Cron (see vercel.json), which sends `Authorization: Bearer <CRON_SECRET>`. */
export async function GET(request: Request) {
  const expected = Buffer.from(`Bearer ${env().CRON_SECRET}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runScheduledJobs();
    log("info", "cron.completed", result);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    log("error", "cron.failed", { error: String(error) });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
