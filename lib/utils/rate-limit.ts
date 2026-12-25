import "server-only";
import { createHmac } from "node:crypto";
import type { Queryable } from "@/lib/database/client";
import { env, envNumber } from "@/lib/env";
import { GatewayError } from "@/lib/errors";

/** Identifies a caller without storing the address itself. */
export function clientHash(request: Request): string {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  return createHmac("sha256", env("ADMIN_TOKEN") ?? "development").update(address).digest("hex").slice(0, 32);
}

const recent = new Map<string, number[]>();

/**
 * Limits calls per client per minute. In-memory counts stop bursts within one
 * server instance; logged requests add what other instances have served.
 */
export async function enforceRateLimit(client: string, db: Queryable | null, now = Date.now()): Promise<void> {
  const limit = envNumber("RATE_LIMIT_PER_MINUTE", 20, 1, 10_000);
  if (recent.size > 5_000) recent.clear();
  const calls = (recent.get(client) ?? []).filter((at) => at > now - 60_000);
  let used = calls.length;
  if (db && used < limit) {
    const result = await db
      .query<{ used: number }>(
        "SELECT count(*)::int AS used FROM llm_requests WHERE client_hash = $1 AND created_at > now() - interval '1 minute'",
        [client],
      )
      .catch(() => null);
    used = Math.max(used, result?.rows[0]?.used ?? 0);
  }
  if (used >= limit) {
    throw new GatewayError("gateway_rate_limited", `This gateway allows ${limit} requests per minute. Try again shortly.`, {
      status: 429,
      retryable: true,
      retryAfterMs: 60_000,
    });
  }
  recent.set(client, [...calls, now]);
}
