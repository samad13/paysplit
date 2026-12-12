"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BENEFICIARY_CATEGORIES, WALLET_ACCENTS, WALLET_CATEGORIES } from "@/lib/constants";
import type { FormState } from "@/lib/form";
import { CURRENCY, MAX_AMOUNT_MINOR, parseAmountToMinor } from "@/lib/money";
import { returnPath, runAction } from "@/server/action";
import { listBanks } from "@/server/banks";
import { db } from "@/server/db";
import { beneficiaries, splitRules, transactions, wallets } from "@/server/db/schema";
import { accountFor, balanceOf, lockUser, move } from "@/server/ledger";
import { paymentProvider, ProviderError } from "@/server/providers";
import { audit, newReference, rateLimit, UserError } from "@/server/support";

const id = z.uuid();
const intent = z.enum(["save", "save_rule"]).default("save");
const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** "" -> null, otherwise a positive amount in kobo. */
const optionalAmount = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value?.trim()) return null;
    const minor = parseAmountToMinor(value);
    if (minor === null || minor <= 0 || minor > MAX_AMOUNT_MINOR) {
      ctx.addIssue({ code: "custom", message: "Enter a positive amount, e.g. 250000 or 250,000.50" });
      return z.NEVER;
    }
    return minor;
  });
const amount = optionalAmount.refine((v): v is number => v !== null, "Enter an amount");

const walletFields = {
  name: z.string().trim().min(1, "Give the wallet a name").max(60),
  category: z.enum(WALLET_CATEGORIES, "Choose a category"),
  target: optionalAmount,
  description: optionalText(200),
  accentColor: z.enum(Object.keys(WALLET_ACCENTS) as [keyof typeof WALLET_ACCENTS]).default("blue"),
  /** The "No Targeted Amount" box: clears any target. */
  noTarget: z.literal("on").optional(),
};
const targetOf = (input: { target: number | null; noTarget?: "on" }) => (input.noTarget ? null : input.target);

export async function createWallet(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ ...walletFields, intent }), async (user, input) => {
    const [wallet] = await db()
      .insert(wallets)
      .values({ userId: user.id, name: input.name, category: input.category, targetMinor: targetOf(input), description: input.description, accentColor: input.accentColor })
      .returning({ id: wallets.id });
    await audit(db(), { userId: user.id, action: "wallet.created", entityId: wallet.id });
    revalidatePath("/", "layout");
    redirect(input.intent === "save_rule" ? `/split?rule=new&wallet=${wallet.id}` : returnPath(formData, `/wallets/${wallet.id}`, wallet.id));
  });
}

export async function updateWallet(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id, ...walletFields }), async (user, input) => {
    const [updated] = await db()
      .update(wallets)
      .set({ name: input.name, category: input.category, targetMinor: targetOf(input), description: input.description, accentColor: input.accentColor })
      .where(and(eq(wallets.id, input.id), eq(wallets.userId, user.id), isNull(wallets.archivedAt)))
      .returning({ id: wallets.id });
    if (!updated) throw new UserError("Wallet not found.");
    revalidatePath("/", "layout");
    const next = returnPath(formData, "");
    if (next) redirect(next);
    return { ok: true, message: "Wallet updated." };
  });
}

export async function archiveWallet(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id }), async (user, input) => {
    await db().transaction(async (tx) => {
      await lockUser(tx, user.id);
      const [wallet] = await tx.select().from(wallets).where(and(eq(wallets.id, input.id), eq(wallets.userId, user.id), isNull(wallets.archivedAt)));
      if (!wallet) throw new UserError("Wallet not found.");
      const balance = await balanceOf(tx, await accountFor(tx, { kind: "wallet", userId: user.id, walletId: wallet.id }));
      if (balance !== 0) throw new UserError("Move this wallet's balance to your salary account before deleting it.");
      await tx.update(wallets).set({ archivedAt: new Date() }).where(eq(wallets.id, wallet.id));
      await tx.update(splitRules).set({ deletedAt: new Date(), status: "paused" }).where(and(eq(splitRules.walletId, wallet.id), isNull(splitRules.deletedAt)));
      await audit(tx, { userId: user.id, action: "wallet.deleted", entityId: wallet.id });
    });
    revalidatePath("/", "layout");
    redirect("/wallets");
  });
}

/** Internal movement: wallet -> salary account. No provider call, settles immediately. */
export async function moveToSalary(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({ walletId: id, amount, idempotencyKey: z.uuid() });
  return runAction(formData, schema, async (user, input) => {
    if (user.kycStatus !== "approved") throw new UserError("Complete identity verification before moving money.");
    await db().transaction(async (tx) => {
      await lockUser(tx, user.id);
      // The form carries a one-time key, so a double submit moves the money once.
      const [duplicate] = await tx.select({ id: transactions.id }).from(transactions).where(eq(transactions.idempotencyKey, input.idempotencyKey));
      if (duplicate) return;

      const [wallet] = await tx.select().from(wallets).where(and(eq(wallets.id, input.walletId), eq(wallets.userId, user.id), isNull(wallets.archivedAt)));
      if (!wallet) throw new UserError("Wallet not found.");
      const walletAccount = await accountFor(tx, { kind: "wallet", userId: user.id, walletId: wallet.id });
      if (input.amount > (await balanceOf(tx, walletAccount))) throw new UserError("That is more than this wallet's available balance.");

      const [txn] = await tx
        .insert(transactions)
        .values({
          userId: user.id,
          reference: newReference("ps"),
          idempotencyKey: input.idempotencyKey,
          type: "wallet_to_salary",
          status: "success",
          amountMinor: input.amount,
          currency: CURRENCY,
          description: `Moved from ${wallet.name} to salary account`,
          sourceLabel: wallet.name,
          destinationLabel: "Salary account",
          walletId: wallet.id,
          settledAt: new Date(),
        })
        .returning({ id: transactions.id });
      await move(tx, {
        transactionId: txn.id,
        memo: "Wallet to salary account",
        from: walletAccount,
        to: await accountFor(tx, { kind: "salary", userId: user.id }),
        amountMinor: input.amount,
      });
      await audit(tx, { userId: user.id, action: "wallet.moved_to_salary", entityId: txn.id, metadata: { amountMinor: input.amount } });
    });
    revalidatePath("/", "layout");
    return { ok: true, message: "Moved to your salary account." };
  });
}

const bankDetails = {
  bankCode: z.string().regex(/^\w{2,10}$/, "Choose a bank"),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Account numbers are 10 digits"),
};

async function resolveAccountName(userId: string, input: { bankCode: string; accountNumber: string }) {
  await rateLimit(`lookup:${userId}`, 20, 60 * 60);
  try {
    return (await paymentProvider().resolveAccount(input)).accountName;
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    if (error.httpStatus === 429 && /daily limit/i.test(error.message)) {
      throw new UserError(
        'Paystack test mode allows only 3 lookups a day at real banks, and today\'s are used up. Choose "Paystack Test Bank (test mode)" with account number 0000000000, or try a real bank tomorrow.',
      );
    }
    throw new UserError(
      error.kind === "rejected"
        ? "We could not find that account. Check the bank and account number."
        : "Account lookup is unavailable right now. Please try again shortly.",
    );
  }
}

/** Step 1 of adding a beneficiary: show whose account this is before anything is saved. */
export async function lookupAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object(bankDetails), async (user, input) => {
    const accountName = await resolveAccountName(user.id, input);
    return { ok: true, data: { accountName, ...input } };
  });
}

export async function createBeneficiary(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    name: z.string().trim().min(1, "Give the beneficiary a name").max(60),
    category: z.enum(BENEFICIARY_CATEGORIES, "Choose a category"),
    ...bankDetails,
    narration: optionalText(80),
    intent,
  });
  return runAction(formData, schema, async (user, input) => {
    // Never trust an account name from the browser: resolve it again here.
    const accountName = await resolveAccountName(user.id, input);
    const bank = (await listBanks()).find((b) => b.code === input.bankCode);
    if (!bank) throw new UserError("Choose a bank from the list.");

    const [beneficiary] = await db()
      .insert(beneficiaries)
      .values({ userId: user.id, name: input.name, category: input.category, bankCode: bank.code, bankName: bank.name, accountNumber: input.accountNumber, accountName, narration: input.narration })
      .returning({ id: beneficiaries.id });
    await audit(db(), { userId: user.id, action: "beneficiary.created", entityId: beneficiary.id });
    revalidatePath("/", "layout");
    redirect(input.intent === "save_rule" ? `/split?rule=new&beneficiary=${beneficiary.id}` : returnPath(formData, `/beneficiaries/${beneficiary.id}`, beneficiary.id));
  });
}

/** Bank details are deliberately not editable: to pay a different account, add a new beneficiary. */
export async function updateBeneficiary(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    id,
    name: z.string().trim().min(1, "Give the beneficiary a name").max(60),
    category: z.enum(BENEFICIARY_CATEGORIES, "Choose a category"),
    narration: optionalText(80),
  });
  return runAction(formData, schema, async (user, input) => {
    const [updated] = await db()
      .update(beneficiaries)
      .set({ name: input.name, category: input.category, narration: input.narration })
      .where(and(eq(beneficiaries.id, input.id), eq(beneficiaries.userId, user.id), isNull(beneficiaries.archivedAt)))
      .returning({ id: beneficiaries.id });
    if (!updated) throw new UserError("Beneficiary not found.");
    revalidatePath("/", "layout");
    const next = returnPath(formData, "");
    if (next) redirect(next);
    return { ok: true, message: "Beneficiary updated." };
  });
}

export async function archiveBeneficiary(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id }), async (user, input) => {
    await db().transaction(async (tx) => {
      await lockUser(tx, user.id);
      const [beneficiary] = await tx
        .select()
        .from(beneficiaries)
        .where(and(eq(beneficiaries.id, input.id), eq(beneficiaries.userId, user.id), isNull(beneficiaries.archivedAt)));
      if (!beneficiary) throw new UserError("Beneficiary not found.");
      const inFlight = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(eq(transactions.beneficiaryId, beneficiary.id), inArray(transactions.status, ["pending", "retrying"])));
      if (inFlight.length > 0) throw new UserError("A transfer to this beneficiary is still in progress. Try again once it completes.");
      await tx.update(beneficiaries).set({ archivedAt: new Date() }).where(eq(beneficiaries.id, beneficiary.id));
      await tx.update(splitRules).set({ deletedAt: new Date(), status: "paused" }).where(and(eq(splitRules.beneficiaryId, beneficiary.id), isNull(splitRules.deletedAt)));
      await audit(tx, { userId: user.id, action: "beneficiary.deleted", entityId: beneficiary.id });
    });
    revalidatePath("/", "layout");
    redirect("/beneficiaries");
  });
}
