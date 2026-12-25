import { getDatabase } from "@/lib/database/client";
import { loadSettings } from "@/lib/database/settings";
import { embeddingConfig } from "@/lib/embeddings";
import { GatewayError } from "@/lib/errors";
import { configuredProviders } from "@/lib/providers";
import { handler } from "@/lib/utils/http";
import type { HealthResponse } from "@/types";

/** Public: says what is configured, never how. */
export const GET = handler(async () => {
  const database: HealthResponse["database"] = {
    state: "not_configured",
    message: "DATABASE_URL is not set, so caching, analytics and saved settings are off.",
    latencyMs: null,
  };
  let cacheEnabled = true;
  const db = getDatabase();
  if (db) {
    const started = performance.now();
    try {
      // Touch every table and the vector type, so a half-applied schema shows up.
      await db.query(
        `SELECT '[1]'::vector, (SELECT count(*) FROM (SELECT id FROM cache_entries LIMIT 1) a),
                (SELECT count(*) FROM (SELECT id FROM llm_requests LIMIT 1) b),
                (SELECT count(*) FROM (SELECT id FROM provider_usage LIMIT 1) c)`,
      );
      cacheEnabled = (await loadSettings(db)).cacheEnabled;
      Object.assign(database, { state: "ready", message: "Connected.", latencyMs: Math.round(performance.now() - started) });
    } catch (error) {
      const e = error instanceof GatewayError ? error : null;
      database.state = e?.code === "database_schema_missing" ? "schema_missing" : "unreachable";
      database.message = e?.message ?? "The database did not respond.";
    }
  }
  const providers = configuredProviders().length;
  const embeddings = embeddingConfig() !== null;
  const ready = database.state === "ready";
  const body: HealthResponse = {
    status: providers === 0 ? "setup_required" : ready && embeddings ? "ok" : "degraded",
    database,
    providersConfigured: providers,
    embeddingsConfigured: embeddings,
    semanticCache: !ready ? "unavailable" : !cacheEnabled ? "disabled" : embeddings ? "ready" : "exact_only",
    time: new Date().toISOString(),
  };
  return Response.json(body);
});
