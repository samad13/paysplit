/**
 * Provider ports. The split engine, ledger and scheduler depend only on these
 * interfaces and on the normalised types below; no provider SDK or payload
 * shape leaks past the adapters in this folder.
 */

/**
 * `rejected`: the provider understood the request and said no. Nothing happened.
 * `unavailable`: timeout, network error or 5xx. The outcome is UNKNOWN and must
 * be reconciled before anything is retried.
 */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "rejected" | "unavailable",
    public readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export type TransferState = {
  status: "pending" | "success" | "failed" | "reversed";
  reason?: string;
};

export type CollectionAccountDetails = {
  customerCode: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
};

export type PaymentWebhookEvent = { key: string; type: string } & (
  | {
      kind: "pay_in";
      reference: string;
      amountMinor: number;
      currency: string;
      customerCode: string | null;
      accountNumber: string | null;
      senderName: string | null;
      paidAt: Date;
    }
  | { kind: "transfer"; reference: string; state: TransferState }
  | { kind: "ignored" }
);

export interface PaymentProvider {
  readonly name: string;
  createCollectionAccount(input: {
    email: string;
    firstName: string;
    lastName: string;
    phone: string;
  }): Promise<CollectionAccountDetails>;
  listBanks(): Promise<{ name: string; code: string }[]>;
  resolveAccount(input: { bankCode: string; accountNumber: string }): Promise<{ accountName: string }>;
  createRecipient(input: { name: string; bankCode: string; accountNumber: string }): Promise<{ recipientCode: string }>;
  /** `reference` is the idempotency key: the provider refuses to pay the same reference twice. */
  transfer(input: { reference: string; amountMinor: number; recipientCode: string; reason: string }): Promise<TransferState>;
  getTransfer(reference: string): Promise<TransferState | "not_found">;
  /** Verifies the signature and normalises the event. Throws if the signature is wrong. */
  parseWebhook(rawBody: string, signature: string | null): PaymentWebhookEvent;
  /** Sign a payload the way the provider would. Used only by the sandbox pay-in simulator. */
  signWebhook(rawBody: string): string;
}

export type VerificationResult = {
  status: "approved" | "rejected" | "action_required" | "pending_review";
  livenessPassed: boolean | null;
  selfieMatched: boolean | null;
  /** Safe to show to the user. */
  message: string;
};

export interface VerificationProvider {
  readonly name: string;
  readonly idTypes: readonly { value: string; label: string; digits: number }[];
  /** Identity lookup plus liveness, in one normalised result. */
  startKyc(input: { idType: string; idNumber: string; selfieBase64: string }): Promise<VerificationResult>;
}
