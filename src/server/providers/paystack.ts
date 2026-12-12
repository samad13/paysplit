import { createHmac, timingSafeEqual } from "node:crypto";
import { providerRequest } from "./http";
import {
  ProviderError,
  type CollectionAccountDetails,
  type PaymentProvider,
  type PaymentWebhookEvent,
  type TransferState,
} from "./types";

const BASE_URL = "https://api.paystack.co";

type Envelope<T> = { status: boolean; message: string; data: T };

/** Paystack (test mode): dedicated virtual accounts, account lookup, transfers, webhooks. */
export class PaystackProvider implements PaymentProvider {
  readonly name = "paystack";

  constructor(private readonly secretKey: string) {}

  private async call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await providerRequest<Envelope<T>>(`${BASE_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.secretKey}` },
      body,
    });
    if (!res?.status) throw new ProviderError(res?.message ?? "Paystack rejected the request", "rejected");
    return res.data;
  }

  async createCollectionAccount(input: { email: string; firstName: string; lastName: string; phone: string }): Promise<CollectionAccountDetails> {
    // Creating a customer with an existing email returns that customer, so this is safe to repeat.
    const customer = await this.call<{ customer_code: string }>("POST", "/customer", {
      email: input.email,
      first_name: input.firstName,
      last_name: input.lastName,
      phone: input.phone,
    });
    const account = await this.call<{ account_number: string; account_name: string; bank: { name: string } }>(
      "POST",
      "/dedicated_account",
      { customer: customer.customer_code, preferred_bank: "test-bank" },
    );
    return {
      customerCode: customer.customer_code,
      accountNumber: account.account_number,
      accountName: account.account_name,
      bankName: account.bank.name,
    };
  }

  async listBanks() {
    // Paystack lists about 300 Nigerian banks; one page of 500 gets them all.
    const banks = await this.call<{ name: string; code: string; active: boolean }[]>("GET", "/bank?country=nigeria&perPage=500");
    const seen = new Set<string>();
    return banks
      .filter((b) => b.active !== false && !seen.has(b.code) && seen.add(b.code))
      .map((b) => ({ name: b.name, code: b.code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async resolveAccount(input: { bankCode: string; accountNumber: string }) {
    const query = new URLSearchParams({ account_number: input.accountNumber, bank_code: input.bankCode });
    const data = await this.call<{ account_name: string }>("GET", `/bank/resolve?${query}`);
    return { accountName: data.account_name };
  }

  async createRecipient(input: { name: string; bankCode: string; accountNumber: string }) {
    const data = await this.call<{ recipient_code: string }>("POST", "/transferrecipient", {
      type: "nuban",
      name: input.name,
      account_number: input.accountNumber,
      bank_code: input.bankCode,
      currency: "NGN",
    });
    return { recipientCode: data.recipient_code };
  }

  async transfer(input: { reference: string; amountMinor: number; recipientCode: string; reason: string }): Promise<TransferState> {
    const data = await this.call<{ status: string }>("POST", "/transfer", {
      source: "balance",
      amount: input.amountMinor,
      recipient: input.recipientCode,
      reference: input.reference,
      reason: input.reason,
      currency: "NGN",
    });
    return normaliseTransferStatus(data.status);
  }

  async getTransfer(reference: string): Promise<TransferState | "not_found"> {
    try {
      const data = await this.call<{ status: string; reason?: string }>("GET", `/transfer/verify/${encodeURIComponent(reference)}`);
      return normaliseTransferStatus(data.status);
    } catch (error) {
      if (error instanceof ProviderError && error.kind === "rejected" && (error.httpStatus === 404 || /not found/i.test(error.message))) {
        return "not_found";
      }
      throw error;
    }
  }

  signWebhook(rawBody: string): string {
    return createHmac("sha512", this.secretKey).update(rawBody).digest("hex");
  }

  parseWebhook(rawBody: string, signature: string | null): PaymentWebhookEvent {
    const expected = Buffer.from(this.signWebhook(rawBody), "hex");
    const given = Buffer.from(signature ?? "", "hex");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new ProviderError("Invalid webhook signature", "rejected", 401);
    }

    const body = JSON.parse(rawBody) as { event?: string; data?: Record<string, unknown> };
    const type = String(body.event ?? "unknown");
    const data = body.data ?? {};
    const reference = typeof data.reference === "string" ? data.reference : "";
    const key = `${type}:${data.id ?? reference}`;

    // Only credits to a dedicated account count as salary. Card and other
    // channels on the same Paystack account are ignored.
    if (type === "charge.success" && data.channel === "dedicated_nuban" && reference) {
      const customer = (data.customer ?? {}) as Record<string, unknown>;
      const auth = (data.authorization ?? {}) as Record<string, unknown>;
      const amount = Number(data.amount);
      if (!Number.isSafeInteger(amount) || amount <= 0) return { key, type, kind: "ignored" };
      const paidAt = new Date(String(data.paid_at ?? data.paidAt ?? ""));
      return {
        key,
        type,
        kind: "pay_in",
        reference,
        amountMinor: amount,
        currency: String(data.currency ?? "NGN"),
        customerCode: typeof customer.customer_code === "string" ? customer.customer_code : null,
        accountNumber: typeof auth.receiver_bank_account_number === "string" ? auth.receiver_bank_account_number : null,
        senderName: typeof auth.sender_name === "string" ? auth.sender_name : null,
        paidAt: Number.isNaN(paidAt.getTime()) ? new Date() : paidAt,
      };
    }

    if ((type === "transfer.success" || type === "transfer.failed" || type === "transfer.reversed") && reference) {
      const status = type === "transfer.success" ? "success" : type === "transfer.failed" ? "failed" : "reversed";
      const reason = typeof data.gateway_response === "string" ? data.gateway_response : undefined;
      return { key, type, kind: "transfer", reference, state: { status, reason } };
    }

    return { key, type, kind: "ignored" };
  }
}

function normaliseTransferStatus(status: string): TransferState {
  switch (status) {
    case "success":
      return { status: "success" };
    case "failed":
    case "abandoned":
    case "rejected":
    case "blocked":
      return { status: "failed", reason: `Paystack reported the transfer as ${status}` };
    case "reversed":
      return { status: "reversed" };
    case "otp":
      // The transfer exists at Paystack but is waiting for a dashboard OTP.
      return { status: "pending", reason: "Awaiting OTP. Disable transfer OTP in the Paystack dashboard." };
    default:
      // pending, processing, queued, received, and anything new: not final.
      return { status: "pending" };
  }
}
