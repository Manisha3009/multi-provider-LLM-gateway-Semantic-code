import "server-only";
import { GatewayError, type ErrorCode } from "@/lib/errors";
import { envNumber } from "@/lib/env";
import { adapters, configuredProviders, isConfigured } from "@/lib/providers";
import { CATALOG, defaultModelOf, listModels } from "@/lib/providers/catalog";
import { withRetry } from "@/lib/providers/retry";
import type { GenerateInput, GenerateOutput } from "@/lib/providers/types";
import type { AppSettings, ProviderId } from "@/types";

export interface Route {
  provider: ProviderId;
  model: string;
}

/** Works out which provider and model a request is for, and rejects unknown models. */
export function resolveRoute(requested: { provider?: ProviderId; model?: string }, settings: AppSettings): Route {
  const provider = requested.provider ?? settings.defaultProvider;
  const model =
    requested.model ?? (provider === settings.defaultProvider ? settings.defaultModel : defaultModelOf(provider));
  const available = listModels(provider, settings.customModels).map((m) => m.id);
  if (!available.includes(model)) {
    throw new GatewayError("invalid_request", `${CATALOG[provider].name} has no model "${model}" here.`, {
      status: 400,
      details: { availableModels: available },
    });
  }
  return { provider, model };
}

/** Problems of the provider, which another provider may not have. */
const FALLBACK_CODES = new Set<ErrorCode>([
  "provider_not_configured",
  "provider_auth",
  "provider_quota",
  "provider_rate_limited",
  "provider_timeout",
  "provider_unavailable",
  "provider_model_not_found",
]);

export interface CallRecord extends Route {
  success: boolean;
  error: GatewayError | null;
  attempts: number;
  latencyMs: number;
  output: GenerateOutput | null;
}

export interface RoutedResult extends Route {
  output: GenerateOutput;
  latencyMs: number;
  fallback: { from: ProviderId; reason: string } | null;
}

/**
 * Calls the chosen provider. Only when `allowFallback` is on does it try the
 * other configured providers, and the result always says that it did.
 */
export async function routeGenerate(
  route: Route,
  input: Omit<GenerateInput, "model">,
  options: { allowFallback: boolean; deadline: number; onCall?: (call: CallRecord) => void },
): Promise<RoutedResult> {
  const candidates: Route[] = [route];
  if (options.allowFallback) {
    for (const provider of configuredProviders()) {
      if (provider !== route.provider) candidates.push({ provider, model: defaultModelOf(provider) });
    }
  }

  let firstError: GatewayError | null = null;
  for (const candidate of candidates) {
    const { provider, model } = candidate;
    const started = performance.now();
    try {
      if (!isConfigured(provider)) {
        throw new GatewayError("provider_not_configured", `${CATALOG[provider].name} has no API key configured.`, {
          provider,
          status: 503,
        });
      }
      const { value: output, attempts } = await withRetry(
        provider,
        (signal) => adapters[provider].generate({ ...input, model }, signal),
        {
          maxRetries: envNumber("PROVIDER_MAX_RETRIES", 2, 0, 5),
          timeoutMs: envNumber("PROVIDER_TIMEOUT_MS", 60_000, 1_000, 110_000),
          deadline: options.deadline,
        },
      );
      if (!output.text.trim()) {
        throw new GatewayError(
          "provider_empty_response",
          output.truncated
            ? "The model used its whole output limit before answering. Raise the limit and try again."
            : `${CATALOG[provider].name} returned an empty answer.`,
          { provider, status: 502, retryable: true },
        );
      }
      const latencyMs = Math.round(performance.now() - started);
      options.onCall?.({ ...candidate, success: true, error: null, attempts, latencyMs, output });
      return {
        ...candidate,
        output,
        latencyMs,
        fallback: firstError ? { from: route.provider, reason: firstError.message } : null,
      };
    } catch (raw) {
      const error = raw instanceof GatewayError ? raw : new GatewayError("internal_error", "Unexpected provider failure.", { provider });
      if (!(raw instanceof GatewayError)) console.error("[router]", raw);
      if (error.code !== "provider_not_configured") {
        const latencyMs = Math.round(performance.now() - started);
        options.onCall?.({ ...candidate, success: false, error, attempts: error.attempts, latencyMs, output: null });
      }
      firstError ??= error;
      if (!FALLBACK_CODES.has(error.code)) throw error;
    }
  }
  throw firstError!;
}
