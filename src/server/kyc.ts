import { eq } from "drizzle-orm";
import { db } from "./db";
import { collectionAccounts, kycVerifications, profiles } from "./db/schema";
import { notify } from "./notify";
import { paymentProvider, ProviderError, verificationProviderFor } from "./providers";
import { audit, log, rateLimit, UserError } from "./support";

/**
 * Run identity verification with the provider for the user's country and
 * store only the outcome. The ID number and the selfie are passed straight to
 * the provider and are never written to our database or logs.
 */
export async function submitKyc(userId: string, input: { idType: string; idNumber: string; selfieBase64: string }) {
  const [profile] = await db().select().from(profiles).where(eq(profiles.id, userId));
  if (!profile.country || !profile.phone) throw new UserError("Add your country and phone number first.");
  if (profile.kycStatus === "approved") throw new UserError("Your identity is already verified.");

  const provider = verificationProviderFor(profile.country);
  if (!provider) throw new UserError("Identity verification is not available in your country yet.");
  const idType = provider.idTypes.find((t) => t.value === input.idType);
  if (!idType || !new RegExp(`^\\d{${idType.digits}}$`).test(input.idNumber)) {
    throw new UserError(`Enter a valid ${idType?.label ?? "ID"} number (${idType?.digits ?? 11} digits).`);
  }
  await rateLimit(`kyc:${userId}`, 5, 60 * 60);

  let result;
  try {
    result = await provider.startKyc(input);
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    log("warn", "kyc.provider_error", { userId, kind: error.kind, status: error.httpStatus });
    // The check did not run, so the user's status does not change.
    throw new UserError("The verification service is unavailable right now. Nothing was submitted; please try again shortly.");
  }

  await db().transaction(async (tx) => {
    await tx.insert(kycVerifications).values({
      userId,
      provider: provider.name,
      idType: input.idType,
      idLast4: input.idNumber.slice(-4),
      status: result.status,
      livenessPassed: result.livenessPassed,
      selfieMatched: result.selfieMatched,
      message: result.message,
    });
    await tx.update(profiles).set({ kycStatus: result.status }).where(eq(profiles.id, userId));
    await audit(tx, { userId, action: "kyc.result", metadata: { provider: provider.name, idType: input.idType, status: result.status } });
  });

  if (result.status === "approved" || result.status === "rejected") {
    await notify({
      userId,
      type: "kyc_result",
      title: result.status === "approved" ? "Identity verified" : "Identity verification unsuccessful",
      body: result.status === "approved" ? "Your identity is verified. You can now receive salary and run splits." : result.message,
      link: "/verification",
      dedupeKey: `kyc:${userId}:${result.status}:${new Date().toISOString().slice(0, 13)}`,
      mandatory: true,
    });
  }
  if (result.status === "approved") await provisionCollectionAccount(userId);
  return result;
}

/**
 * Give a verified user their dedicated salary account. Safe to call again:
 * an active account is returned untouched, a failed one is retried.
 */
export async function provisionCollectionAccount(userId: string): Promise<void> {
  const [profile] = await db().select().from(profiles).where(eq(profiles.id, userId));
  if (profile.kycStatus !== "approved") throw new UserError("Complete identity verification to get a salary account.");
  const [existing] = await db().select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  if (existing?.status === "active") return;

  const provider = paymentProvider();
  await db()
    .insert(collectionAccounts)
    .values({ userId, provider: provider.name, status: "pending" })
    .onConflictDoUpdate({ target: collectionAccounts.userId, set: { status: "pending", failureReason: null } });

  try {
    const details = await provider.createCollectionAccount({
      email: profile.email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      phone: profile.phone ?? "",
    });
    await db().update(collectionAccounts).set({ status: "active", ...details }).where(eq(collectionAccounts.userId, userId));
    await audit(db(), { userId, action: "account.provisioned" });
    await notify({
      userId,
      type: "account_ready",
      title: "Your salary account is ready",
      body: `Share ${details.accountNumber} (${details.bankName}) with your employer to receive salary into PaySplit.`,
      link: "/dashboard",
      dedupeKey: `account:${userId}`,
    });
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    log("warn", "account.provision_failed", { userId, kind: error.kind, status: error.httpStatus });
    await db()
      .update(collectionAccounts)
      .set({ status: "failed", failureReason: error.kind === "rejected" ? error.message : "The payment provider was unavailable." })
      .where(eq(collectionAccounts.userId, userId));
  }
}
