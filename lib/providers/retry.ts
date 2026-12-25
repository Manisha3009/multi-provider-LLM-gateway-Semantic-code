import { GatewayError } from "@/lib/errors";
import type { ProviderId } from "@/types";
import { normalizeProviderError } from "./errors";

export interface RetryOptions {
  maxRetries: number;
  /** Limit for a single attempt. */
  timeoutMs: number;
  /** Epoch ms after which nothing new starts and running calls are aborted. */
  deadline: number;
  baseDelayMs?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs a provider call with a per-attempt timeout. Rate limits and temporary
 * failures are retried with exponential backoff and jitter, honouring
 * Retry-After. Timeouts are not retried: the caller has waited long enough.
 */
export async function withRetry<T>(
  provider: ProviderId,
  call: (signal: AbortSignal) => Promise<T>,
  { maxRetries, timeoutMs, deadline, baseDelayMs = 400 }: RetryOptions,
): Promise<{ value: T; attempts: number }> {
  for (let attempt = 1; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new GatewayError("provider_timeout", "The request ran out of time.", { provider, status: 504, retryable: true });
    }
    const signal = AbortSignal.timeout(Math.min(timeoutMs, remaining));
    try {
      return { value: await call(signal), attempts: attempt };
    } catch (raw) {
      const error = normalizeProviderError(provider, raw, signal);
      error.attempts = attempt;
      const delay = error.retryAfterMs ?? baseDelayMs * 2 ** (attempt - 1) * (0.75 + Math.random() * 0.5);
      const canRetry =
        error.retryable &&
        error.code !== "provider_timeout" &&
        attempt <= maxRetries &&
        delay <= 10_000 &&
        Date.now() + delay < deadline;
      if (!canRetry) throw error;
      await sleep(delay);
    }
  }
}
