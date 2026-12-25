import "server-only";
import { randomUUID } from "node:crypto";
import { logRequest, logUsage, type RequestLog, type UsageLog } from "@/lib/analytics/log";
import { estimateCost } from "@/lib/analytics/pricing";
import { normalizePrompt, scopeHash, sha256 } from "@/lib/cache/normalize";
import { findExact, findSimilar, recordHit, storeEntry, type CachedAnswer } from "@/lib/cache/repository";
import { chooseMatch } from "@/lib/cache/similarity";
import type { Database } from "@/lib/database/client";
import { environmentSettings, loadSettings } from "@/lib/database/settings";
import { embed, embeddingConfig, type Embedding } from "@/lib/embeddings";
import { GatewayError } from "@/lib/errors";
import { CATALOG, listModels } from "@/lib/providers/catalog";
import { estimateTokens } from "@/lib/utils/tokens";
import type { ChatInput } from "@/lib/validation/schemas";
import type { AppSettings, CacheResult, ChatResponse, ProviderId, TraceStep } from "@/types";
import { resolveRoute, routeGenerate, type CallRecord } from "./router";

/** Stays under maxDuration of the chat route, so callers get an error, not a dropped connection. */
const REQUEST_BUDGET_MS = 110_000;

const percent = (n: number) => `${(n * 100).toFixed(1)}%`;

interface Context {
  db: Database | null;
  clientHash: string;
}

/** One gateway request: exact lookup, semantic lookup, provider call, store, log. */
export async function runChat(input: ChatInput, { db, clientHash }: Context): Promise<ChatResponse> {
  const started = performance.now();
  const deadline = Date.now() + REQUEST_BUDGET_MS;
  const elapsed = () => Math.round(performance.now() - started);
  const trace: TraceStep[] = [];
  const warnings: string[] = [];
  const usage: UsageLog[] = [];

  async function step<T>(id: TraceStep["id"], label: string, work: () => Promise<{ value: T; detail: string }>): Promise<T> {
    const from = performance.now();
    try {
      const { value, detail } = await work();
      trace.push({ id, label, status: "done", ms: Math.round(performance.now() - from), detail });
      return value;
    } catch (error) {
      const detail = error instanceof GatewayError ? error.message : "Unexpected error";
      trace.push({ id, label, status: "failed", ms: Math.round(performance.now() - from), detail });
      throw error;
    }
  }
  const skip = (id: TraceStep["id"], label: string, detail: string) =>
    trace.push({ id, label, status: "skipped", ms: null, detail });

  // The database is an optimisation for chat, never a requirement: without it
  // the prompt still reaches the provider and the response says what was lost.
  let settings: AppSettings;
  let database = db;
  if (!database) warnings.push("No database is configured, so this answer was not cached or logged.");
  try {
    settings = await loadSettings(database);
  } catch (error) {
    settings = environmentSettings();
    database = null;
    warnings.push(`${error instanceof GatewayError ? error.message : "Database error."} This answer was not cached or logged.`);
  }

  const route = resolveRoute(input, settings);
  const priceOf = (provider: ProviderId, model: string) =>
    listModels(provider, settings.customModels).find((m) => m.id === model)?.price ?? null;

  const bypassReason = !database
    ? "The cache needs a working database"
    : !settings.cacheEnabled
      ? "The semantic cache is switched off in Settings"
      : !input.useCache
        ? "This request asked to skip the cache"
        : input.history.length > 0
          ? "The answer depends on the earlier conversation"
          : null;

  const cache: CacheResult = {
    status: bypassReason ? "bypass" : "miss",
    reason: bypassReason,
    threshold: settings.similarityThreshold,
    similarity: null,
    entryId: null,
    matchedPrompt: null,
    cachedAt: null,
    timeSavedMs: null,
    costAvoidedUsd: null,
    nearest: null,
    stored: false,
  };

  const normalized = normalizePrompt(input.prompt);
  const promptHash = sha256(normalized);
  const scope = {
    scopeHash: scopeHash(input.system),
    ...(settings.cacheScope === "model" ? { provider: route.provider, model: route.model } : {}),
  };
  let embedding: Embedding | null = null;
  let hit: CachedAnswer | null = null;

  if (bypassReason) {
    skip("exact", "Exact lookup", bypassReason);
  } else {
    // A failing cache must not fail the request.
    try {
      hit = await step("exact", "Exact lookup", async () => {
        const value = await findExact(database!, promptHash, scope);
        return { value, detail: value ? "The same prompt is stored" : "No identical prompt" };
      });
      if (hit) {
        cache.status = "exact_hit";
        cache.similarity = 1;
      } else {
        const config = embeddingConfig();
        if (!config) {
          skip("embed", "Embedding", "No OpenAI or Google key for embeddings");
          warnings.push("Only identical prompts can match: semantic matching needs an OpenAI or Google key for embeddings.");
        } else {
          const from = performance.now();
          try {
            embedding = await step("embed", "Embedding", async () => {
              const value = await embed(normalized, config, deadline);
              return { value, detail: `${config.model}, ${value.vector.length} dimensions` };
            });
            usage.push({
              provider: config.provider, model: config.model, kind: "embedding", success: true, errorCode: null,
              attempts: embedding.attempts, latencyMs: Math.round(performance.now() - from), inputTokens: embedding.tokens,
              outputTokens: 0, usageEstimated: embedding.tokensEstimated, estimatedCost: embedding.costUsd,
            });
          } catch (error) {
            const e = error instanceof GatewayError ? error : null;
            if (!e) console.error("[embedding]", error);
            usage.push({
              provider: config.provider, model: config.model, kind: "embedding", success: false,
              errorCode: e?.code ?? "internal_error", attempts: e?.attempts ?? 1,
              latencyMs: Math.round(performance.now() - from), inputTokens: null, outputTokens: null,
              usageEstimated: false, estimatedCost: null,
            });
            warnings.push(`Semantic lookup was skipped: ${e?.message ?? "the embedding call failed."}`);
          }
        }
        if (embedding) {
          const { vector, config: used } = embedding;
          hit = await step("search", "Vector search", async () => {
            const candidates = await findSimilar(database!, vector, used.model, scope, 5);
            const { match, nearest } = chooseMatch(input.prompt, candidates, settings.similarityThreshold);
            if (nearest) {
              cache.nearest = { prompt: nearest.prompt, similarity: nearest.similarity, rejectedBecause: nearest.rejectedBecause };
            }
            const detail = match
              ? `${percent(match.similarity)} similar, threshold ${percent(settings.similarityThreshold)}`
              : nearest
                ? `Closest is ${percent(nearest.similarity)}, not used: ${nearest.rejectedBecause.toLowerCase()}`
                : "No stored prompts to compare with";
            return { value: match, detail };
          });
          if (hit) {
            cache.status = "semantic_hit";
            cache.similarity = hit.similarity;
          }
        } else {
          skip("search", "Vector search", "No embedding to search with");
        }
      }
    } catch (error) {
      if (!(error instanceof GatewayError)) console.error("[cache]", error);
      hit = null;
      warnings.push("The cache lookup failed, so the provider was called directly.");
    }
  }

  /** Writes the logs. Analytics problems are reported, never fatal. */
  async function finish(entry: Omit<RequestLog, "requestedProvider" | "requestedModel" | "prompt" | "clientHash">): Promise<string> {
    if (!database) return randomUUID();
    const results = await Promise.allSettled([
      logRequest(database, {
        ...entry, requestedProvider: route.provider, requestedModel: route.model, prompt: input.prompt, clientHash,
      }),
      ...usage.map((u) => logUsage(database!, u)),
    ]);
    if (results.some((r) => r.status === "rejected")) warnings.push("This request could not be fully logged.");
    const logged = results[0];
    return logged?.status === "fulfilled" ? (logged.value as string) : randomUUID();
  }

  const embeddingCost = embedding?.costUsd ?? 0;

  if (hit && database) {
    skip("provider", CATALOG[route.provider].name, "Not called: answered from the cache");
    await recordHit(database, hit.id, hit.similarity).catch(() => warnings.push("The hit counter could not be updated."));
    const latencyMs = elapsed();
    // Both numbers come from measurements: the stored call and this request.
    cache.timeSavedMs = Math.max(0, hit.latencyMs - latencyMs);
    cache.costAvoidedUsd = estimateCost(priceOf(hit.provider, hit.model), hit.inputTokens, hit.outputTokens);
    cache.entryId = hit.id;
    cache.matchedPrompt = hit.prompt;
    cache.cachedAt = new Date(hit.createdAt).toISOString();
    cache.nearest = null;
    const id = await finish({
      provider: hit.provider, model: hit.model, status: "success", errorCode: null, latencyMs,
      inputTokens: 0, outputTokens: 0, usageEstimated: false, cacheStatus: cache.status, similarity: hit.similarity,
      cacheEntryId: hit.id, estimatedCost: embeddingCost, costAvoided: cache.costAvoidedUsd, timeSavedMs: cache.timeSavedMs,
    });
    return {
      id, content: hit.response, provider: hit.provider, model: hit.model,
      requestedProvider: route.provider, requestedModel: route.model, fallback: null, truncated: false, cache,
      usage: { inputTokens: 0, outputTokens: 0, estimated: false },
      latencyMs, providerLatencyMs: null, estimatedCostUsd: embeddingCost, trace, warnings,
    };
  }

  const recordCall = (call: CallRecord) => {
    const tokens = call.output ? tokensOf(call.output, input) : null;
    usage.push({
      provider: call.provider, model: call.model, kind: "chat", success: call.success, errorCode: call.error?.code ?? null,
      attempts: call.attempts, latencyMs: call.latencyMs, inputTokens: tokens?.inputTokens ?? null,
      outputTokens: tokens?.outputTokens ?? null, usageEstimated: tokens?.estimated ?? false,
      estimatedCost: tokens ? estimateCost(priceOf(call.provider, call.model), tokens.inputTokens, tokens.outputTokens) : null,
    });
  };

  let result;
  try {
    result = await step("provider", CATALOG[route.provider].name, async () => {
      const value = await routeGenerate(
        route,
        {
          messages: [...input.history, { role: "user", content: input.prompt }],
          system: input.system || undefined,
          maxOutputTokens: input.maxOutputTokens,
        },
        { allowFallback: input.allowFallback ?? settings.fallbackEnabled, deadline, onCall: recordCall },
      );
      return {
        value,
        detail: value.fallback ? `Answered by ${CATALOG[value.provider].name} (${value.model}) after a fallback` : value.model,
      };
    });
  } catch (raw) {
    const error = raw instanceof GatewayError ? raw : new GatewayError("internal_error", "Something went wrong in the gateway.");
    if (!(raw instanceof GatewayError)) console.error("[gateway]", raw);
    await finish({
      provider: route.provider, model: route.model, status: "error", errorCode: error.code, latencyMs: elapsed(),
      inputTokens: null, outputTokens: null, usageEstimated: false, cacheStatus: cache.status, similarity: null,
      cacheEntryId: null, estimatedCost: embeddingCost || null, costAvoided: null, timeSavedMs: null,
    });
    throw error;
  }

  const { output } = result;
  const tokens = tokensOf(output, input);
  const chatCost = estimateCost(priceOf(result.provider, result.model), tokens.inputTokens, tokens.outputTokens);
  const estimatedCostUsd = chatCost === null ? null : chatCost + embeddingCost;
  const latencyMs = elapsed();

  if (bypassReason) {
    skip("store", "Store answer", bypassReason);
  } else if (output.truncated) {
    skip("store", "Store answer", "The answer was cut off, so it is not reused");
  } else {
    try {
      cache.entryId = await step("store", "Store answer", async () => ({
        value: await storeEntry(database!, {
          originalPrompt: input.prompt, normalizedPrompt: normalized, promptHash, scopeHash: scope.scopeHash,
          embedding: embedding ? { vector: embedding.vector, model: embedding.config.model } : null,
          response: output.text, provider: result.provider, model: result.model,
          inputTokens: tokens.inputTokens, outputTokens: tokens.outputTokens, usageEstimated: tokens.estimated,
          latencyMs: result.latencyMs, ttlSeconds: settings.cacheTtlSeconds,
        }),
        detail: embedding ? "Answer and embedding saved" : "Answer saved without an embedding",
      }));
      cache.stored = true;
    } catch (error) {
      if (!(error instanceof GatewayError)) console.error("[cache]", error);
      warnings.push("The answer could not be stored in the cache.");
    }
  }

  const id = await finish({
    provider: result.provider, model: result.model, status: "success", errorCode: null, latencyMs,
    inputTokens: tokens.inputTokens, outputTokens: tokens.outputTokens, usageEstimated: tokens.estimated,
    cacheStatus: cache.status, similarity: null, cacheEntryId: cache.entryId, estimatedCost: estimatedCostUsd,
    costAvoided: null, timeSavedMs: null,
  });

  return {
    id, content: output.text, provider: result.provider, model: result.model,
    requestedProvider: route.provider, requestedModel: route.model, fallback: result.fallback, truncated: output.truncated,
    cache, usage: tokens, latencyMs, providerLatencyMs: result.latencyMs, estimatedCostUsd, trace, warnings,
  };
}

/** Provider-reported usage, or a labelled estimate when there is none. */
function tokensOf(output: { text: string; usage: { inputTokens: number; outputTokens: number } | null }, input: ChatInput) {
  if (output.usage) return { ...output.usage, estimated: false };
  const sent = [input.system ?? "", ...input.history.map((m) => m.content), input.prompt].join("\n");
  return { inputTokens: estimateTokens(sent), outputTokens: estimateTokens(output.text), estimated: true };
}
