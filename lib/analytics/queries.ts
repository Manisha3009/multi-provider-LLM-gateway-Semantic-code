import "server-only";
import type { Queryable } from "@/lib/database/client";
import type {
  AnalyticsRange,
  AnalyticsResponse,
  CacheStatsResponse,
  ProviderId,
  ProviderModelStats,
  ProviderStatus,
  RecentRequest,
} from "@/types";
import { buckets } from "./buckets";

const HIT = "cache_status IN ('exact_hit', 'semantic_hit')";

export async function cacheStats(db: Queryable, range: AnalyticsRange, tz: string): Promise<CacheStatsResponse> {
  const window = buckets(range, tz);
  const start = window[0]!.start;
  const [entries, totals, embeddingCost, series, providers] = await Promise.all([
    db.query<CacheStatsResponse["entries"]>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE expires_at IS NULL OR expires_at > now())::int AS active,
              count(*) FILTER (WHERE expires_at <= now())::int AS expired,
              count(embedding)::int AS embeddings
         FROM cache_entries`,
    ),
    db.query<Omit<CacheStatsResponse["totals"], "hits" | "hitRate" | "embeddingCostUsd">>(
      `SELECT count(*) FILTER (WHERE cache_status = 'exact_hit')::int AS "exactHits",
              count(*) FILTER (WHERE cache_status = 'semantic_hit')::int AS "semanticHits",
              count(*) FILTER (WHERE cache_status = 'miss')::int AS misses,
              count(*) FILTER (WHERE cache_status = 'bypass')::int AS bypassed,
              avg(similarity_score) FILTER (WHERE cache_status = 'semantic_hit')::float8 AS "avgSemanticSimilarity",
              COALESCE(sum(cost_avoided), 0)::float8 AS "costAvoidedUsd",
              COALESCE(sum(time_saved_ms), 0)::float8 AS "timeSavedMs",
              avg(latency_ms) FILTER (WHERE response_status = 'success')::float8 AS "avgLatencyMs",
              avg(latency_ms) FILTER (WHERE ${HIT})::float8 AS "avgHitLatencyMs",
              avg(latency_ms) FILTER (WHERE cache_status = 'miss' AND response_status = 'success')::float8 AS "avgMissLatencyMs"
         FROM llm_requests WHERE created_at >= $1`,
      [start],
    ),
    db.query<{ cost: number }>(
      `SELECT COALESCE(sum(estimated_cost), 0)::float8 AS cost
         FROM provider_usage WHERE kind = 'embedding' AND created_at >= $1`,
      [start],
    ),
    db.query<CacheStatsResponse["series"][number]>(
      `SELECT b.label AS bucket,
              count(*) FILTER (WHERE r.cache_status = 'exact_hit')::int AS "exactHits",
              count(*) FILTER (WHERE r.cache_status = 'semantic_hit')::int AS "semanticHits",
              count(*) FILTER (WHERE r.cache_status = 'miss')::int AS misses,
              avg(r.latency_ms) FILTER (WHERE r.${HIT})::float8 AS "hitLatencyMs",
              avg(r.latency_ms) FILTER (WHERE r.cache_status = 'miss' AND r.response_status = 'success')::float8 AS "missLatencyMs",
              COALESCE(sum(r.cost_avoided), 0)::float8 AS "costAvoidedUsd"
         FROM unnest($1::timestamptz[], $2::timestamptz[], $3::text[]) AS b(start_at, end_at, label)
         LEFT JOIN llm_requests r ON r.created_at >= b.start_at AND r.created_at < b.end_at
        GROUP BY b.start_at, b.label ORDER BY b.start_at`,
      [window.map((w) => w.start), window.map((w) => w.end), window.map((w) => w.label)],
    ),
    db.query<{ provider: ProviderId; requests: number }>(
      `SELECT provider, count(*)::int AS requests FROM llm_requests
        WHERE created_at >= $1 GROUP BY provider ORDER BY requests DESC, provider`,
      [start],
    ),
  ]);
  const t = totals.rows[0]!;
  const hits = t.exactHits + t.semanticHits;
  const lookups = hits + t.misses;
  return {
    range,
    entries: entries.rows[0]!,
    totals: {
      ...t,
      hits,
      hitRate: lookups ? hits / lookups : null,
      embeddingCostUsd: embeddingCost.rows[0]!.cost,
    },
    series: series.rows,
    providers: providers.rows,
  };
}

export async function providerAnalytics(db: Queryable, range: AnalyticsRange, tz: string): Promise<AnalyticsResponse> {
  const start = buckets(range, tz)[0]!.start;
  const [models, recent] = await Promise.all([
    db.query<ProviderModelStats>(
      `SELECT provider, model, kind, count(*)::int AS requests,
              count(*) FILTER (WHERE success)::int AS succeeded,
              count(*) FILTER (WHERE NOT success)::int AS failed,
              avg(latency_ms) FILTER (WHERE success)::float8 AS "avgLatencyMs",
              COALESCE(sum(input_tokens), 0)::float8 AS "inputTokens",
              COALESCE(sum(output_tokens), 0)::float8 AS "outputTokens",
              COALESCE(bool_or(usage_estimated), false) AS "hasEstimatedUsage",
              COALESCE(sum(estimated_cost), 0)::float8 AS "estimatedCostUsd",
              count(*) FILTER (WHERE success AND estimated_cost IS NULL)::int AS "unpricedCalls"
         FROM provider_usage WHERE created_at >= $1
        GROUP BY provider, model, kind ORDER BY kind, requests DESC, provider, model`,
      [start],
    ),
    db.query<RecentRequest>(
      `SELECT id, provider, model, requested_provider AS "requestedProvider", left(prompt, 200) AS prompt,
              response_status AS status, error_code AS "errorCode", cache_status AS "cacheStatus",
              similarity_score AS similarity, latency_ms AS "latencyMs",
              estimated_cost::float8 AS "estimatedCostUsd", created_at AS "createdAt"
         FROM llm_requests WHERE created_at >= $1 ORDER BY created_at DESC LIMIT 25`,
      [start],
    ),
  ]);
  return { range, models: models.rows, recent: recent.rows };
}

/** Outcome of the latest real chat call per provider. */
export async function lastCalls(db: Queryable): Promise<Map<ProviderId, NonNullable<ProviderStatus["lastCall"]>>> {
  const { rows } = await db.query<{ provider: ProviderId; success: boolean; errorCode: string | null; at: string }>(
    `SELECT DISTINCT ON (provider) provider, success, error_code AS "errorCode", created_at AS at
       FROM provider_usage WHERE kind = 'chat' ORDER BY provider, created_at DESC`,
  );
  return new Map(rows.map(({ provider, ...call }) => [provider, call]));
}
