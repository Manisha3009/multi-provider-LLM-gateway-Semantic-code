export interface Endpoint {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  access: "public" | "access" | "admin";
  summary: string;
  fields?: [name: string, type: string, text: string][];
  body?: object;
  response: object;
}

const ID = "6f1c2a34-0d8e-4c55-9f0e-2b7a1c9d3e10";

export const ENDPOINTS: Endpoint[] = [
  {
    method: "POST",
    path: "/api/chat",
    access: "access",
    summary: "Answers a prompt from the cache when a similar enough one is stored, otherwise from the chosen provider.",
    fields: [
      ["prompt", "string, required", "Up to 20,000 characters."],
      ["provider", "openai, anthropic, google, groq", "Defaults to the provider in Settings."],
      ["model", "string", "A model listed by GET /api/providers."],
      ["system", "string", "Instruction for the model. Answers are only reused under the same instruction."],
      ["history", "array of turns", "Earlier { role, content } turns, ending with the assistant. Sending any skips the cache."],
      ["maxOutputTokens", "integer, default 8192", "Thinking counts towards this on reasoning models."],
      ["useCache", "boolean, default true", "false skips both reading and writing the cache."],
      ["allowFallback", "boolean", "Overrides the fallback setting for this request."],
    ],
    body: { prompt: "Explain semantic caching to me", provider: "openai" },
    response: {
      id: ID,
      content: "Semantic caching stores answers by meaning…",
      provider: "openai",
      model: "gpt-6.2-sol",
      requestedProvider: "openai",
      requestedModel: "gpt-6.2-sol",
      fallback: null,
      truncated: false,
      cache: {
        status: "semantic_hit",
        reason: null,
        threshold: 0.9,
        similarity: 0.93,
        entryId: ID,
        matchedPrompt: "What is semantic caching?",
        cachedAt: "2026-12-25T06:30:00.000Z",
        timeSavedMs: 2140,
        costAvoidedUsd: 0.0021,
        nearest: null,
        stored: false,
      },
      usage: { inputTokens: 0, outputTokens: 0, estimated: false },
      latencyMs: 310,
      providerLatencyMs: null,
      estimatedCostUsd: 0.0000001,
      trace: [{ id: "exact", label: "Exact lookup", status: "done", ms: 12, detail: "No identical prompt" }],
      warnings: [],
    },
  },
  {
    method: "POST",
    path: "/api/cache/search",
    access: "access",
    summary: "Ranks stored prompts by cosine similarity. Makes one embedding call, no LLM call, and does not count as a hit.",
    fields: [
      ["prompt", "string, required", "The text to compare."],
      ["provider, model", "string", "Limit the search. All stored answers are searched by default."],
      ["threshold", "0.5 to 1", "Defaults to the saved threshold."],
      ["limit", "1 to 20, default 5", "Number of matches to return."],
    ],
    body: { prompt: "How does a semantic cache work?", limit: 3 },
    response: {
      threshold: 0.9,
      embeddingModel: "text-embedding-3-small",
      matches: [
        {
          id: ID, prompt: "What is semantic caching?", response: "Semantic caching stores answers by meaning…", provider: "openai",
          model: "gpt-6.2-sol", similarity: 0.87, aboveThreshold: false, createdAt: "2026-12-25T06:30:00.000Z", expiresAt: "2026-12-26T06:30:00.000Z",
        },
      ],
    },
  },
  {
    method: "GET",
    path: "/api/cache/stats?range=7d&tz=Asia/Kolkata",
    access: "access",
    summary: "Totals and a time series of hits, misses, latency and estimated savings.",
    fields: [
      ["range", "24h, 7d or 30d", "24h is grouped by hour, the others by day."],
      ["tz", "IANA time zone, default UTC", "Where days and hours begin."],
    ],
    response: {
      range: "7d",
      entries: { total: 42, active: 40, expired: 2, embeddings: 42 },
      totals: {
        exactHits: 18, semanticHits: 11, hits: 29, misses: 42, bypassed: 3, hitRate: 0.408, avgSemanticSimilarity: 0.94, costAvoidedUsd: 0.061,
        embeddingCostUsd: 0.00001, timeSavedMs: 74200, avgLatencyMs: 1480, avgHitLatencyMs: 240, avgMissLatencyMs: 2350,
      },
      series: [{ bucket: "2026-12-25T00:00", exactHits: 4, semanticHits: 2, misses: 6, hitLatencyMs: 220, missLatencyMs: 2280, costAvoidedUsd: 0.012 }],
      providers: [{ provider: "openai", requests: 51 }],
    },
  },
  {
    method: "GET",
    path: "/api/cache/entries?status=active&page=1",
    access: "access",
    summary: "Lists stored answers, 20 per page by default.",
    fields: [
      ["q", "string", "Text to find in prompts and answers."],
      ["provider", "provider id", "Only this provider's answers."],
      ["status", "all, active or expired", "Defaults to all."],
      ["sort", "newest, hits or expiry", "Defaults to newest."],
      ["page, pageSize", "integers", "Up to 100 per page."],
    ],
    response: { entries: [{ id: ID, originalPrompt: "What is semantic caching?", provider: "openai", model: "gpt-6.2-sol", hitCount: 3, expired: false, "…": "…" }], total: 1, page: 1, pageSize: 20 },
  },
  { method: "DELETE", path: `/api/cache/entries/${ID}`, access: "admin", summary: "Deletes one entry.", response: { deleted: 1 } },
  {
    method: "DELETE", path: "/api/cache/clear", access: "admin", summary: "Deletes every entry. The confirm field guards against accidents. Analytics history is kept.",
    body: { confirm: "CLEAR" }, response: { deleted: 42 },
  },
  { method: "POST", path: "/api/cache/cleanup", access: "admin", summary: "Deletes expired entries. They are never served, so this only frees space.", response: { deleted: 2 } },
  {
    method: "GET", path: "/api/providers", access: "access", summary: "Providers, whether each has a key, their models with prices, and the outcome of the latest real call.",
    response: {
      providers: [{ id: "openai", name: "OpenAI", configured: true, envVar: "OPENAI_API_KEY", models: [{ id: "gpt-6.2-sol", label: "GPT-6.2 Sol", price: { input: 2, output: 10 }, custom: false }], lastCall: { success: true, errorCode: null, at: "2026-12-25T06:30:00.000Z" }, "…": "…" }],
      embedding: { provider: "openai", model: "text-embedding-3-small", dimensions: 1536 },
    },
  },
  { method: "POST", path: "/api/providers/test", access: "admin", summary: "Checks a key by listing the provider's models, which spends no tokens.", body: { provider: "openai" }, response: { ok: true, latencyMs: 412, message: "OpenAI accepted the key." } },
  {
    method: "GET", path: "/api/analytics?range=7d&tz=Asia/Kolkata", access: "access", summary: "Per-model calls, failures, latency, tokens and estimated cost, plus the 25 latest requests.",
    response: {
      range: "7d",
      models: [{ provider: "openai", model: "gpt-6.2-sol", kind: "chat", requests: 42, succeeded: 41, failed: 1, avgLatencyMs: 2100, inputTokens: 900, outputTokens: 14200, hasEstimatedUsage: false, estimatedCostUsd: 0.1438, unpricedCalls: 0 }],
      recent: [{ id: ID, provider: "openai", model: "gpt-6.2-sol", prompt: "What is semantic caching?", status: "success", cacheStatus: "miss", latencyMs: 2310, "…": "…" }],
    },
  },
  { method: "GET", path: "/api/settings", access: "access", summary: "Current settings. persistent is false when there is no database to save to.", response: { settings: { cacheEnabled: true, similarityThreshold: 0.9, cacheTtlSeconds: 86400, cacheScope: "model", fallbackEnabled: false, defaultProvider: "openai", defaultModel: "gpt-6.2-sol", customModels: [] }, persistent: true } },
  { method: "PATCH", path: "/api/settings", access: "admin", summary: "Changes any of the settings. Leave out the ones to keep.", body: { similarityThreshold: 0.88, fallbackEnabled: true }, response: { settings: { similarityThreshold: 0.88, fallbackEnabled: true, "…": "…" }, persistent: true } },
  {
    method: "GET", path: "/api/health", access: "public", summary: "What is configured and whether the database answers. Contains no secrets.",
    response: { status: "ok", database: { state: "ready", message: "Connected.", latencyMs: 24 }, providersConfigured: 2, embeddingsConfigured: true, semanticCache: "ready", time: "2026-12-25T06:30:00.000Z" },
  },
];

export const ERRORS: [status: string, codes: string, text: string][] = [
  ["400", "invalid_request", "A field is missing or invalid. details lists each one."],
  ["401", "unauthorized", "The admin token is missing or wrong."],
  ["404", "not_found", "The cache entry does not exist."],
  ["422", "provider_refused", "The model declined to answer."],
  ["429", "gateway_rate_limited, provider_rate_limited", "Too many requests, here or at the provider."],
  ["502", "provider_auth, provider_quota, provider_unavailable, provider_model_not_found, provider_rejected, provider_empty_response", "The provider could not answer."],
  ["503", "provider_not_configured, embedding_not_configured, database_not_configured, database_unreachable, database_schema_missing, access_not_configured", "Something still has to be set up."],
  ["504", "provider_timeout", "The provider took too long."],
];

export const STAGES: [title: string, text: string, sample: string][] = [
  ["Prompt validation", "Zod checks the types, lengths and names before anything is spent.", "{ prompt: \"Explain semantic caching to me\" } is valid"],
  ["Normalization and exact lookup", "Case, spacing and closing punctuation are evened out. An identical prompt is answered straight away.", "\"explain semantic caching to me\": no identical prompt"],
  ["Embedding generation", "The embedding model turns the meaning of the prompt into 1,536 numbers.", "[0.012, -0.044, 0.031, …]"],
  ["Semantic cache search", "pgvector finds the stored prompts with the smallest cosine distance, for the same model and system instruction.", "\"What is semantic caching?\" at 93%"],
  ["Similarity threshold check", "The best match is used at or above the threshold, unless the numbers in the two prompts differ.", "93% is at least 90%, so this is a cache hit"],
  ["Provider router, on a miss", "The chosen provider is called with a timeout and retries. Another one is tried only when fallback is on.", "openai, gpt-6.2-sol"],
  ["Response normalization", "Each provider's format becomes the same text, token counts and stop reason.", "{ text, usage: { inputTokens, outputTokens }, truncated }"],
  ["Save and return", "The answer is stored with its embedding and expiry, the request is logged, and the caller gets the answer.", "stored for 1 day, then expires"],
];
