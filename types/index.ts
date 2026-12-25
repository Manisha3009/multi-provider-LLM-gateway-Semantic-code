// Types shared by the API routes and the browser. Nothing here may hold a secret.

export const PROVIDER_IDS = ["openai", "anthropic", "google", "groq"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type CacheStatus = "exact_hit" | "semantic_hit" | "miss" | "bypass";
export type CacheScope = "model" | "any";

export interface ModelPrice {
  /** USD per million input tokens. */
  input: number;
  /** USD per million output tokens. */
  output: number;
}

export interface ModelInfo {
  id: string;
  label: string;
  /** null when no price is configured: costs are then left blank, not guessed. */
  price: ModelPrice | null;
  custom: boolean;
}

export interface CustomModel extends ModelPrice {
  provider: ProviderId;
  id: string;
}

export interface AppSettings {
  cacheEnabled: boolean;
  similarityThreshold: number;
  cacheTtlSeconds: number;
  cacheScope: CacheScope;
  fallbackEnabled: boolean;
  defaultProvider: ProviderId;
  defaultModel: string;
  /** Extra models, or price overrides when the id matches a built-in model. */
  customModels: CustomModel[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface TraceStep {
  id: "exact" | "embed" | "search" | "provider" | "store";
  label: string;
  status: "done" | "skipped" | "failed";
  ms: number | null;
  detail: string;
}

export interface CacheResult {
  status: CacheStatus;
  /** Why the cache was not consulted, for `bypass`. */
  reason: string | null;
  threshold: number;
  similarity: number | null;
  entryId: string | null;
  matchedPrompt: string | null;
  cachedAt: string | null;
  /** Measured latency of the original call minus this request's latency. */
  timeSavedMs: number | null;
  costAvoidedUsd: number | null;
  /** Closest stored prompt on a miss, so the threshold can be tuned. */
  nearest: { prompt: string; similarity: number; rejectedBecause: string } | null;
  stored: boolean;
}

export interface ChatResponse {
  id: string;
  content: string;
  provider: ProviderId;
  model: string;
  requestedProvider: ProviderId;
  requestedModel: string;
  fallback: { from: ProviderId; reason: string } | null;
  truncated: boolean;
  cache: CacheResult;
  usage: { inputTokens: number; outputTokens: number; estimated: boolean };
  latencyMs: number;
  providerLatencyMs: number | null;
  estimatedCostUsd: number | null;
  trace: TraceStep[];
  warnings: string[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; retryable: boolean; provider?: ProviderId; details?: unknown };
}

export interface CacheMatch {
  id: string;
  prompt: string;
  response: string;
  provider: ProviderId;
  model: string;
  similarity: number;
  aboveThreshold: boolean;
  createdAt: string;
  expiresAt: string | null;
}

export interface CacheSearchResponse {
  threshold: number;
  embeddingModel: string;
  matches: CacheMatch[];
}

export interface CacheEntry {
  id: string;
  originalPrompt: string;
  normalizedPrompt: string;
  response: string;
  provider: ProviderId;
  model: string;
  hasEmbedding: boolean;
  embeddingModel: string | null;
  similarityScore: number | null;
  inputTokens: number;
  outputTokens: number;
  usageEstimated: boolean;
  latencyMs: number;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
  hitCount: number;
  lastHitAt: string | null;
}

export interface CacheEntriesResponse {
  entries: CacheEntry[];
  total: number;
  page: number;
  pageSize: number;
}

export type AnalyticsRange = "24h" | "7d" | "30d";

export interface CacheStatsResponse {
  range: AnalyticsRange;
  /** Current contents of the cache, not limited by range. */
  entries: { total: number; active: number; expired: number; embeddings: number };
  totals: {
    exactHits: number;
    semanticHits: number;
    hits: number;
    misses: number;
    bypassed: number;
    /** hits / (hits + misses), null before the first lookup. */
    hitRate: number | null;
    avgSemanticSimilarity: number | null;
    costAvoidedUsd: number;
    embeddingCostUsd: number;
    timeSavedMs: number;
    avgLatencyMs: number | null;
    avgHitLatencyMs: number | null;
    avgMissLatencyMs: number | null;
  };
  series: {
    bucket: string;
    exactHits: number;
    semanticHits: number;
    misses: number;
    hitLatencyMs: number | null;
    missLatencyMs: number | null;
    costAvoidedUsd: number;
  }[];
  providers: { provider: ProviderId; requests: number }[];
}

export interface ProviderModelStats {
  provider: ProviderId;
  model: string;
  kind: "chat" | "embedding";
  requests: number;
  succeeded: number;
  failed: number;
  avgLatencyMs: number | null;
  inputTokens: number;
  outputTokens: number;
  hasEstimatedUsage: boolean;
  estimatedCostUsd: number;
  /** Successful calls to models with no configured price, left out of the cost. */
  unpricedCalls: number;
}

export interface RecentRequest {
  id: string;
  provider: ProviderId;
  model: string;
  requestedProvider: ProviderId;
  prompt: string;
  status: "success" | "error";
  errorCode: string | null;
  cacheStatus: CacheStatus;
  similarity: number | null;
  latencyMs: number;
  estimatedCostUsd: number | null;
  createdAt: string;
}

export interface AnalyticsResponse {
  range: AnalyticsRange;
  models: ProviderModelStats[];
  recent: RecentRequest[];
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  configured: boolean;
  envVar: string;
  keyUrl: string;
  pricingUrl: string;
  models: ModelInfo[];
  /** Outcome of the latest real call. null before the first one or without a database. */
  lastCall: { success: boolean; errorCode: string | null; at: string } | null;
}

export interface ProvidersResponse {
  providers: ProviderStatus[];
  embedding: { provider: "openai" | "google"; model: string; dimensions: number } | null;
}

export type DatabaseState = "ready" | "not_configured" | "unreachable" | "schema_missing";

export interface HealthResponse {
  status: "ok" | "degraded" | "setup_required";
  database: { state: DatabaseState; message: string; latencyMs: number | null };
  providersConfigured: number;
  embeddingsConfigured: boolean;
  semanticCache: "ready" | "exact_only" | "disabled" | "unavailable";
  time: string;
}

export interface SettingsResponse {
  settings: AppSettings;
  /** false when there is no database to save to; the values then come from the environment. */
  persistent: boolean;
}

export interface AuthState {
  signedIn: boolean;
  /** Reading pages and chatting needs sign-in. */
  accessRequired: boolean;
  /** Deployed without a usable ADMIN_TOKEN. */
  misconfigured: boolean;
  /** No ADMIN_TOKEN in development: everything is unlocked. */
  open: boolean;
}

export interface ProviderTestResponse {
  ok: boolean;
  latencyMs: number;
  message: string;
}
