import { providerRequest } from "./http";
import { ProviderError, type VerificationProvider, type VerificationResult } from "./types";

type LivenessResponse = {
  entity?: { face?: { face_detected?: boolean }; liveness?: { liveness_check?: boolean } };
};
type SelfieResponse = { entity?: { selfie_verification?: { match?: boolean } } };

/** Dojah (Nigeria): BVN or NIN matched against a selfie, plus a liveness check. */
export class DojahProvider implements VerificationProvider {
  readonly name = "dojah";
  readonly idTypes = [
    { value: "bvn", label: "BVN", digits: 11 },
    { value: "nin", label: "NIN", digits: 11 },
  ] as const;

  constructor(private readonly config: { baseUrl: string; appId: string; secretKey: string }) {}

  private post<T>(path: string, body: unknown): Promise<T> {
    return providerRequest<T>(`${this.config.baseUrl}${path}`, {
      method: "POST",
      // Dojah takes the raw secret key: a "Bearer" prefix is rejected.
      headers: { Authorization: this.config.secretKey, AppId: this.config.appId },
      body,
      timeoutMs: 30_000,
    });
  }

  async startKyc(input: { idType: string; idNumber: string; selfieBase64: string }): Promise<VerificationResult> {
    if (input.idType !== "bvn" && input.idType !== "nin") {
      throw new ProviderError("Unsupported ID type", "rejected");
    }

    const liveness = await this.post<LivenessResponse>("/api/v1/ml/liveness", { image: input.selfieBase64 });
    const alive = liveness.entity?.face?.face_detected !== false && liveness.entity?.liveness?.liveness_check === true;
    if (!alive) {
      return {
        status: "action_required",
        livenessPassed: false,
        selfieMatched: null,
        message: "We could not confirm a live face. Retake the selfie in good light, facing the camera, without glasses.",
      };
    }

    let match: SelfieResponse;
    try {
      match = await this.post<SelfieResponse>(`/api/v1/kyc/${input.idType}/verify`, {
        [input.idType]: input.idNumber,
        selfie_image: input.selfieBase64,
      });
    } catch (error) {
      if (error instanceof ProviderError && error.kind === "rejected" && error.httpStatus === 404) {
        return {
          status: "rejected",
          livenessPassed: true,
          selfieMatched: null,
          message: `No record was found for that ${input.idType.toUpperCase()}. Check the number and try again.`,
        };
      }
      throw error;
    }

    if (match.entity?.selfie_verification?.match !== true) {
      return {
        status: "action_required",
        livenessPassed: true,
        selfieMatched: false,
        message: `Your selfie did not match the photo on your ${input.idType.toUpperCase()} record. Please try again.`,
      };
    }

    return { status: "approved", livenessPassed: true, selfieMatched: true, message: "Your identity has been verified." };
  }
}
