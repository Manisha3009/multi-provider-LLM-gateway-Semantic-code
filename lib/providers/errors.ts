import { GatewayError } from "@/lib/errors";
import { PROVIDER_ENV } from "@/lib/env";
import type { ProviderId } from "@/types";
import { CATALOG } from "./catalog";

/** Error fields the four SDKs have in common. */
interface SdkError {
  status?: number;
  code?: string | null;
  type?: string | null;
  message?: string;
  headers?: Headers;
}

function retryAfterMs(headers: Headers | undefined): number | undefined {
  const raw = headers?.get?.("retry-after");
  if (!raw) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

/** Removes anything key-shaped and shortens the text before it reaches a client or a log. */
export function safeMessage(message: string): string {
  return message
    .replace(/\b(sk|gsk|AIza)[-_A-Za-z0-9*.]{6,}/g, "[hidden]")
    .replace(/\s+/g, " ")
    .slice(0, 300);
}

/** Turns any SDK, network or timeout failure into one GatewayError vocabulary. */
export function normalizeProviderError(provider: ProviderId, error: unknown, signal?: AbortSignal): GatewayError {
  if (error instanceof GatewayError) return error;
  const name = CATALOG[provider].name;
  const e = (error ?? {}) as SdkError;
  const detail = safeMessage(e.message ?? "");

  if (signal?.aborted) {
    return new GatewayError("provider_timeout", `${name} did not answer in time.`, { provider, status: 504, retryable: true });
  }

  const status = typeof e.status === "number" ? e.status : undefined;
  if (status === undefined) {
    return new GatewayError("provider_unavailable", `Could not reach ${name}.`, { provider, status: 502, retryable: true });
  }
  if (status === 401 || status === 403 || /api key not valid|invalid api key/i.test(detail)) {
    return new GatewayError(
      "provider_auth",
      `${name} rejected the API key. Check ${PROVIDER_ENV[provider]} and that the account has access to this model.`,
      { provider, status: 502 },
    );
  }
  if (status === 402 || e.code === "insufficient_quota" || e.type === "insufficient_quota") {
    return new GatewayError("provider_quota", `The ${name} account has no credit or quota left.`, { provider, status: 502 });
  }
  if (status === 429) {
    return new GatewayError("provider_rate_limited", `${name} is rate limiting this account. Try again shortly.`, {
      provider,
      status: 429,
      retryable: true,
      retryAfterMs: retryAfterMs(e.headers),
    });
  }
  if (status === 404) {
    return new GatewayError(
      "provider_model_not_found",
      `${name} does not offer this model to your account. Pick another model or update the list in Settings.`,
      { provider, status: 502 },
    );
  }
  if (status === 408 || status === 409 || status >= 500) {
    return new GatewayError("provider_unavailable", `${name} had a temporary problem (HTTP ${status}).`, {
      provider,
      status: 502,
      retryable: true,
      retryAfterMs: retryAfterMs(e.headers),
    });
  }
  return new GatewayError("provider_rejected", `${name} rejected the request: ${detail || `HTTP ${status}`}`, {
    provider,
    status: 502,
  });
}
