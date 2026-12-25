import { GatewayError } from "@/lib/errors";
import { adapters, isConfigured } from "@/lib/providers";
import { CATALOG } from "@/lib/providers/catalog";
import { withRetry } from "@/lib/providers/retry";
import { requireAdmin } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { providerTestSchema } from "@/lib/validation/schemas";
import type { ProviderTestResponse } from "@/types";

/** Checks a key by listing models, which spends no tokens. */
export const POST = handler(async (request) => {
  requireAdmin(request);
  const { provider } = await parseBody(request, providerTestSchema);
  const started = performance.now();
  const reply = (ok: boolean, message: string) =>
    Response.json({ ok, message, latencyMs: Math.round(performance.now() - started) } satisfies ProviderTestResponse);
  if (!isConfigured(provider)) return reply(false, `${CATALOG[provider].name} has no API key configured.`);
  try {
    await withRetry(provider, (signal) => adapters[provider].ping(signal), {
      maxRetries: 0,
      timeoutMs: 10_000,
      deadline: Date.now() + 10_000,
    });
    return reply(true, `${CATALOG[provider].name} accepted the key.`);
  } catch (error) {
    return reply(false, error instanceof GatewayError ? error.message : "The check failed.");
  }
});
