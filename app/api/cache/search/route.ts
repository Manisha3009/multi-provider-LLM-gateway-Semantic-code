import { logUsage } from "@/lib/analytics/log";
import { normalizePrompt } from "@/lib/cache/normalize";
import { findSimilar } from "@/lib/cache/repository";
import { sameNumbers } from "@/lib/cache/similarity";
import { requireDatabase } from "@/lib/database/client";
import { loadSettings } from "@/lib/database/settings";
import { embed, embeddingConfig } from "@/lib/embeddings";
import { GatewayError } from "@/lib/errors";
import { requireAccess } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { clientHash, enforceRateLimit } from "@/lib/utils/rate-limit";
import { cacheSearchSchema } from "@/lib/validation/schemas";
import type { CacheSearchResponse } from "@/types";

export const maxDuration = 30;

/** Ranks stored prompts by similarity without calling an LLM or counting a hit. */
export const POST = handler(async (request) => {
  requireAccess(request);
  const input = await parseBody(request, cacheSearchSchema);
  const db = requireDatabase();
  const config = embeddingConfig();
  if (!config) {
    throw new GatewayError(
      "embedding_not_configured",
      "Similarity search needs an OpenAI or Google API key to create embeddings.",
      { status: 503 },
    );
  }
  await enforceRateLimit(clientHash(request), db);
  const settings = await loadSettings(db);
  const threshold = input.threshold ?? settings.similarityThreshold;
  const started = performance.now();
  const embedding = await embed(normalizePrompt(input.prompt), config, Date.now() + 20_000);
  await logUsage(db, {
    provider: config.provider,
    model: config.model,
    kind: "embedding",
    success: true,
    errorCode: null,
    attempts: embedding.attempts,
    latencyMs: Math.round(performance.now() - started),
    inputTokens: embedding.tokens,
    outputTokens: 0,
    usageEstimated: embedding.tokensEstimated,
    estimatedCost: embedding.costUsd,
  });
  const found = await findSimilar(db, embedding.vector, config.model, { provider: input.provider, model: input.model }, input.limit);
  const body: CacheSearchResponse = {
    threshold,
    embeddingModel: config.model,
    matches: found.map((m) => ({
      id: m.id,
      prompt: m.prompt,
      response: m.response,
      provider: m.provider,
      model: m.model,
      similarity: m.similarity,
      aboveThreshold: m.similarity >= threshold && sameNumbers(input.prompt, m.prompt),
      createdAt: new Date(m.createdAt).toISOString(),
      expiresAt: m.expiresAt && new Date(m.expiresAt).toISOString(),
    })),
  };
  return Response.json(body);
});
