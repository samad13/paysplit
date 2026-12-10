import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { SUPPORTED_COUNTRIES, verificationProviderFor } from "@/server/providers";
import { getLatestKycAttempt } from "@/server/queries";
import { requireUser } from "@/server/session";
import { KycWizard } from "./kyc-wizard";

export const metadata: Metadata = { title: "Complete KYC" };

export default async function VerificationPage() {
  const user = await requireUser();
  const attempt = await getLatestKycAttempt(user.id);
  const approved = user.kycStatus === "approved";
  const provider = verificationProviderFor(user.country ?? "NG");

  return (
    <>
      <PageHeader title="Complete KYC" crumbs={[["Dashboard", "/dashboard"], ["Onboarding"]]} />
      <KycWizard
        profile={{ firstName: user.firstName, lastName: user.lastName, country: user.country, phone: user.phone }}
        countries={SUPPORTED_COUNTRIES}
        idTypes={provider ? provider.idTypes.map((t) => ({ value: t.value, label: t.label, digits: t.digits })) : null}
        approved={approved}
        summary={
          approved && attempt
            ? { document: `${attempt.idType.toUpperCase()} ending ${attempt.idLast4}`, liveness: attempt.livenessPassed ? "Passed" : "Not passed", verifiedOn: formatDateTime(attempt.createdAt) }
            : null
        }
        lastAttempt={attempt ? { status: attempt.status, message: attempt.message } : null}
      />
    </>
  );
}
