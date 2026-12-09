import { ProviderError } from "./types";

/**
 * JSON over HTTPS with a hard timeout, mapping failures onto the two kinds of
 * ProviderError. Callers get the parsed body for any 2xx response.
 */
export async function providerRequest<T>(
  url: string,
  init: { method: "GET" | "POST"; headers: Record<string, string>; body?: unknown; timeoutMs?: number },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init.timeoutMs ?? 20_000),
      cache: "no-store",
    });
  } catch {
    throw new ProviderError("The provider could not be reached", "unavailable");
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON body; fall through with null.
  }

  if (response.ok) return payload as T;

  const message = extractMessage(payload) ?? `Provider responded with ${response.status}`;
  const unknownOutcome = response.status >= 500 || response.status === 429 || response.status === 408;
  throw new ProviderError(message, unknownOutcome ? "unavailable" : "rejected", response.status);
}

function extractMessage(payload: unknown): string | null {
  if (payload && typeof payload === "object") {
    const p = payload as Record<string, unknown>;
    for (const key of ["message", "error"]) {
      if (typeof p[key] === "string") return p[key] as string;
    }
  }
  return null;
}
