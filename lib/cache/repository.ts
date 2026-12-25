import "server-only";
import type { Database, Queryable } from "@/lib/database/client";
import type { CacheEntriesResponse, CacheEntry, ProviderId } from "@/types";

const LIVE = "(expires_at IS NULL OR expires_at > now())";
const toVector = (values: number[]) => `[${values.join(",")}]`;

export interface CachedAnswer {
  id: string;
  prompt: string;
  response: string;
  provider: ProviderId;
  model: string;
  similarity: number;
  inputTokens: number;
  outputTokens: number;
  usageEstimated: boolean;
  latencyMs: number;
  createdAt: Date;
  expiresAt: Date | null;
}

const ANSWER_COLUMNS = `
  id, original_prompt AS prompt, response, provider, model,
  input_tokens AS "inputTokens", output_tokens AS "outputTokens", usage_estimated AS "usageEstimated",
  latency_ms AS "latencyMs", created_at AS "createdAt", expires_at AS "expiresAt"`;

/** Limits a lookup. Leave provider and model out to search answers of every model. */
export interface LookupScope {
  scopeHash?: string;
  provider?: ProviderId;
  model?: string;
}

export async function findExact(db: Queryable, promptHash: string, scope: LookupScope): Promise<CachedAnswer | null> {
  const { rows } = await db.query<CachedAnswer>(
    `SELECT ${ANSWER_COLUMNS}, 1::float8 AS similarity
       FROM cache_entries
      WHERE prompt_hash = $1 AND scope_hash = $2
        AND ($3::text IS NULL OR provider = $3) AND ($4::text IS NULL OR model = $4)
        AND ${LIVE}
      ORDER BY created_at DESC LIMIT 1`,
    [promptHash, scope.scopeHash ?? "", scope.provider ?? null, scope.model ?? null],
  );
  return rows[0] ?? null;
}

/** Nearest stored prompts by cosine similarity, best first. */
export async function findSimilar(
  db: Database,
  vector: number[],
  embeddingModel: string,
  scope: LookupScope,
  limit: number,
): Promise<CachedAnswer[]> {
  return db.transaction(async (tx) => {
    // The index finds neighbours first and the WHERE clause filters them after,
    // so look at more neighbours than the default 40.
    await tx.query("SET LOCAL hnsw.ef_search = 400");
    const { rows } = await tx.query<CachedAnswer>(
      `SELECT ${ANSWER_COLUMNS}, (1 - (embedding <=> $1::vector))::float8 AS similarity
         FROM cache_entries
        WHERE embedding IS NOT NULL AND embedding_model = $2
          AND ($3::text IS NULL OR scope_hash = $3)
          AND ($4::text IS NULL OR provider = $4) AND ($5::text IS NULL OR model = $5)
          AND ${LIVE}
        ORDER BY embedding <=> $1::vector LIMIT $6`,
      [toVector(vector), embeddingModel, scope.scopeHash ?? null, scope.provider ?? null, scope.model ?? null, limit],
    );
    return rows;
  });
}

export async function recordHit(db: Queryable, id: string, similarity: number): Promise<void> {
  await db.query(
    "UPDATE cache_entries SET hit_count = hit_count + 1, last_hit_at = now(), similarity_score = $2 WHERE id = $1",
    [id, similarity],
  );
}

export interface NewEntry {
  originalPrompt: string;
  normalizedPrompt: string;
  promptHash: string;
  scopeHash: string;
  embedding: { vector: number[]; model: string } | null;
  response: string;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usageEstimated: boolean;
  latencyMs: number;
  ttlSeconds: number;
}

/**
 * Stores an answer. A second answer for the same prompt, model and system
 * instruction replaces the first, so concurrent requests cannot add duplicates.
 */
export async function storeEntry(db: Queryable, entry: NewEntry): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO cache_entries (
       original_prompt, normalized_prompt, prompt_hash, scope_hash, embedding, embedding_model,
       response, provider, model, input_tokens, output_tokens, usage_estimated, latency_ms, expires_at)
     VALUES ($1, $2, $3, $4, $5::vector, $6, $7, $8, $9, $10, $11, $12, $13,
             CASE WHEN $14::int = 0 THEN NULL ELSE now() + make_interval(secs => $14::int) END)
     ON CONFLICT (provider, model, scope_hash, prompt_hash) DO UPDATE SET
       original_prompt = EXCLUDED.original_prompt,
       embedding = COALESCE(EXCLUDED.embedding, cache_entries.embedding),
       embedding_model = COALESCE(EXCLUDED.embedding_model, cache_entries.embedding_model),
       response = EXCLUDED.response,
       input_tokens = EXCLUDED.input_tokens,
       output_tokens = EXCLUDED.output_tokens,
       usage_estimated = EXCLUDED.usage_estimated,
       latency_ms = EXCLUDED.latency_ms,
       created_at = now(),
       expires_at = EXCLUDED.expires_at
     RETURNING id`,
    [
      entry.originalPrompt,
      entry.normalizedPrompt,
      entry.promptHash,
      entry.scopeHash,
      entry.embedding ? toVector(entry.embedding.vector) : null,
      entry.embedding?.model ?? null,
      entry.response,
      entry.provider,
      entry.model,
      entry.inputTokens,
      entry.outputTokens,
      entry.usageEstimated,
      entry.latencyMs,
      entry.ttlSeconds,
    ],
  );
  return rows[0]!.id;
}

const SORTS = {
  newest: "created_at DESC",
  hits: "hit_count DESC, created_at DESC",
  expiry: "expires_at ASC NULLS LAST, created_at DESC",
} as const;

export interface EntryFilter {
  q?: string;
  provider?: ProviderId;
  status: "all" | "active" | "expired";
  sort: keyof typeof SORTS;
  page: number;
  pageSize: number;
}

export async function listEntries(db: Queryable, filter: EntryFilter): Promise<CacheEntriesResponse> {
  // Escape LIKE wildcards so a search for "100%" finds exactly that.
  const pattern = filter.q ? `%${filter.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const where = `
    ($1::text IS NULL OR original_prompt ILIKE $1 OR response ILIKE $1)
    AND ($2::text IS NULL OR provider = $2)
    AND ($3::text = 'all' OR ($3 = 'active') = ${LIVE})`;
  const params = [pattern, filter.provider ?? null, filter.status];
  const count = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM cache_entries WHERE ${where}`, params);
  const list = await db.query<CacheEntry>(
    `SELECT id, original_prompt AS "originalPrompt", normalized_prompt AS "normalizedPrompt", response, provider, model,
            embedding IS NOT NULL AS "hasEmbedding", embedding_model AS "embeddingModel",
            similarity_score AS "similarityScore", input_tokens AS "inputTokens", output_tokens AS "outputTokens",
            usage_estimated AS "usageEstimated", latency_ms AS "latencyMs", created_at AS "createdAt",
            expires_at AS "expiresAt", NOT ${LIVE} AS expired, hit_count AS "hitCount", last_hit_at AS "lastHitAt"
       FROM cache_entries WHERE ${where}
      ORDER BY ${SORTS[filter.sort]}, id LIMIT $4 OFFSET $5`,
    [...params, filter.pageSize, (filter.page - 1) * filter.pageSize],
  );
  return { entries: list.rows, total: count.rows[0]?.total ?? 0, page: filter.page, pageSize: filter.pageSize };
}

export async function deleteEntry(db: Queryable, id: string): Promise<boolean> {
  return (await db.query("DELETE FROM cache_entries WHERE id = $1", [id])).rowCount > 0;
}

export const clearEntries = async (db: Queryable): Promise<number> => (await db.query("DELETE FROM cache_entries")).rowCount;

export const deleteExpired = async (db: Queryable): Promise<number> =>
  (await db.query(`DELETE FROM cache_entries WHERE NOT ${LIVE}`)).rowCount;
