import { after, NextResponse } from "next/server";
import { handlePaymentWebhook } from "@/server/payins";
import { ProviderError } from "@/server/providers";
import { runSplit } from "@/server/split/execute";
import { log } from "@/server/support";

/**
 * Paystack webhook. Authenticated by the HMAC signature over the raw body,
 * not by a session. The event is recorded before we answer; the split then
 * runs after the response so Paystack is never kept waiting. A non-2xx answer
 * makes Paystack retry, which is safe because every handler is idempotent.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  try {
    const { payInId } = await handlePaymentWebhook(rawBody, request.headers.get("x-paystack-signature"));
    if (payInId) {
      after(async () => {
        try {
          await runSplit({ payInId, trigger: "auto" });
        } catch (error) {
          // The scheduler's catch-up run will pick this pay-in up.
          log("error", "webhook.split_failed", { payInId, error: String(error) });
        }
      });
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof ProviderError && error.httpStatus === 401) {
      return NextResponse.json({ error: "invalid signature" }, { status: 401 });
    }
    log("error", "webhook.failed", { error: String(error) });
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
