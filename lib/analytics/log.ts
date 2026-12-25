import "server-only";
import type { Queryable } from "@/lib/database/client";
import type { CacheStatus, ProviderId } from "@/types";

export interface RequestLog {
  provider: ProviderId;
  model: string;
  requestedProvider: ProviderId;
  requestedModel: string;
  prompt: string;
  status: "success" | "error";
  errorCode: string | null;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  usageEstimated: boolean;
  cacheStatus: CacheStatus;
  similarity: number | null;
  cacheEntryId: string | null;
  estimatedCost: number | null;
  costAvoided: number | null;
  timeSavedMs: number | null;
  clientHash: string;
}

export async function logRequest(db: Queryable, r: RequestLog): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO llm_requests (
       provider, model, requested_provider, requested_model, prompt, response_status, error_code, latency_ms,
       input_tokens, output_tokens, usage_estimated, cache_status, similarity_score, cache_entry_id,
       estimated_cost, cost_avoided, time_saved_ms, client_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
             (SELECT id FROM cache_entries WHERE id = $14::uuid), $15, $16, $17, $18)
     RETURNING id`,
    [
      r.provider, r.model, r.requestedProvider, r.requestedModel, r.prompt, r.status, r.errorCode, r.latencyMs,
      r.inputTokens, r.outputTokens, r.usageEstimated, r.cacheStatus, r.similarity, r.cacheEntryId,
      r.estimatedCost, r.costAvoided, r.timeSavedMs, r.clientHash,
    ],
  );
  return rows[0]!.id;
}

export interface UsageLog {
  provider: ProviderId;
  model: string;
  kind: "chat" | "embedding";
  success: boolean;
  errorCode: string | null;
  attempts: number;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  usageEstimated: boolean;
  estimatedCost: number | null;
}

export async function logUsage(db: Queryable, u: UsageLog): Promise<void> {
  await db.query(
    `INSERT INTO provider_usage (
       provider, model, kind, success, error_code, attempts, latency_ms, input_tokens, output_tokens, usage_estimated, estimated_cost)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      u.provider, u.model, u.kind, u.success, u.errorCode, u.attempts, u.latencyMs,
      u.inputTokens, u.outputTokens, u.usageEstimated, u.estimatedCost,
    ],
  );
}
