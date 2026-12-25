import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as analytics } from "@/app/api/analytics/route";
import { GET as authGet, POST as signIn } from "@/app/api/auth/route";
import { POST as cleanup } from "@/app/api/cache/cleanup/route";
import { DELETE as clear } from "@/app/api/cache/clear/route";
import { DELETE as deleteEntry } from "@/app/api/cache/entries/[id]/route";
import { GET as entries } from "@/app/api/cache/entries/route";
import { POST as search } from "@/app/api/cache/search/route";
import { GET as stats } from "@/app/api/cache/stats/route";
import { POST as chat } from "@/app/api/chat/route";
import { GET as health } from "@/app/api/health/route";
import { GET as providers } from "@/app/api/providers/route";
import { GET as settingsGet, PATCH as settingsPatch } from "@/app/api/settings/route";
import { setTestDatabase } from "@/lib/database/client";
import type {
  AnalyticsResponse, ApiErrorBody, CacheEntriesResponse, CacheSearchResponse, CacheStatsResponse, ChatResponse,
  HealthResponse, ProvidersResponse, SettingsResponse,
} from "@/types";
import { startDatabase } from "./helpers/database";
import { read, request } from "./helpers/http";
import { ANTHROPIC, OPENAI_CHAT, OPENAI_EMBED, axis, bodies, json, mockProviders, vectorAt, type Reply } from "./helpers/providers";

let database: Awaited<ReturnType<typeof startDatabase>>;
beforeAll(async () => {
  database = await startDatabase();
});
afterAll(() => database.stop());

/** Similarity of each prompt to "what is photosynthesis". */
const SIMILARITY: Record<string, number> = {
  "what is photosynthesis": 1,
  "explain photosynthesis to me": 0.95,
  "photosynthesis is what kind of band name": 0.6,
};
let mock: ReturnType<typeof mockProviders>;
let answer: (n: number) => Reply;

beforeEach(async () => {
  setTestDatabase(database.db);
  await database.reset();
  vi.stubEnv("OPENAI_API_KEY", "test");
  answer = (n) => json(bodies.openai(`Answer ${n}`));
  mock = mockProviders({
    [OPENAI_CHAT]: (_, n) => answer(n),
    [OPENAI_EMBED]: (call) => json(bodies.openaiEmbedding(vectorAt(SIMILARITY[String(call.body.input)] ?? 0))),
    [ANTHROPIC]: () => json(bodies.anthropic("From Claude")),
  });
});

const ask = async (prompt: string, extra: object = {}) =>
  read<ChatResponse>(await chat(request("/api/chat", { body: { prompt, provider: "openai", ...extra } })));

describe("semantic cache", () => {
  it("misses first, stores the answer, then hits on the identical prompt without embedding again", async () => {
    const first = await ask("What is photosynthesis?");
    expect(first.cache).toMatchObject({ status: "miss", stored: true });
    expect(first.estimatedCostUsd).toBeCloseTo((12 * 2 + 34 * 10 + 5 * 0.02) / 1e6, 12);

    const second = await ask("  what is PHOTOSYNTHESIS ");
    expect(second.content).toBe("Answer 1");
    expect(second.cache).toMatchObject({ status: "exact_hit", similarity: 1, matchedPrompt: "What is photosynthesis?" });
    expect(second.cache.costAvoidedUsd).toBeCloseTo((12 * 2 + 34 * 10) / 1e6, 12);
    expect(mock.to(OPENAI_CHAT)).toHaveLength(1);
    expect(mock.to(OPENAI_EMBED)).toHaveLength(1);
  });

  it("hits on a similar prompt above the threshold and shows the score", async () => {
    await ask("What is photosynthesis?");
    const similar = await ask("Explain photosynthesis to me");
    expect(similar.cache.status).toBe("semantic_hit");
    expect(similar.cache.similarity).toBeCloseTo(0.95, 5);
    expect(similar.cache.matchedPrompt).toBe("What is photosynthesis?");
    expect(mock.to(OPENAI_CHAT)).toHaveLength(1);
  });

  it("misses when only keywords overlap, and reports the closest prompt", async () => {
    await ask("What is photosynthesis?");
    const other = await ask("Photosynthesis is what kind of band name?");
    expect(other.cache.status).toBe("miss");
    expect(other.cache.nearest?.similarity).toBeCloseTo(0.6, 5);
    expect(other.content).toBe("Answer 2");
  });

  it("follows the saved threshold", async () => {
    await ask("What is photosynthesis?");
    await read(await settingsPatch(request("/api/settings", { method: "PATCH", body: { similarityThreshold: 0.97 } })));
    expect((await ask("Explain photosynthesis to me")).cache.status).toBe("miss");
  });

  it("ignores expired entries and refreshes them in place", async () => {
    await ask("What is photosynthesis?");
    await database.db.query("UPDATE cache_entries SET expires_at = now() - interval '1 second'");
    const again = await ask("What is photosynthesis?");
    expect(again.cache.status).toBe("miss");
    expect((await ask("What is photosynthesis?")).content).toBe("Answer 2");
    const list = await read<CacheEntriesResponse>(await entries(request("/api/cache/entries")));
    expect(list.total).toBe(1);
  });

  it("never expires entries when the lifetime is 0", async () => {
    vi.stubEnv("CACHE_TTL_SECONDS", "0");
    await ask("What is photosynthesis?");
    const list = await read<CacheEntriesResponse>(await entries(request("/api/cache/entries")));
    expect(list.entries[0]).toMatchObject({ expiresAt: null, expired: false, hasEmbedding: true });
  });

  it("keeps models apart by default and shares answers when told to", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    await ask("What is photosynthesis?");
    expect((await ask("What is photosynthesis?", { provider: "anthropic" })).content).toBe("From Claude");
    await settingsPatch(request("/api/settings", { method: "PATCH", body: { cacheScope: "any" } }));
    await database.db.query("DELETE FROM cache_entries WHERE provider = 'anthropic'");
    const shared = await ask("What is photosynthesis?", { provider: "anthropic" });
    expect(shared).toMatchObject({ provider: "openai", requestedProvider: "anthropic", cache: { status: "exact_hit" } });
  });

  it("keeps system instructions apart", async () => {
    await ask("What is photosynthesis?");
    expect((await ask("What is photosynthesis?", { system: "Answer as a pirate" })).cache.status).toBe("miss");
  });

  it("skips the cache for follow-up turns, on request, and when switched off", async () => {
    await ask("What is photosynthesis?");
    const history = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }];
    expect((await ask("What is photosynthesis?", { history })).cache.status).toBe("bypass");
    expect((await ask("What is photosynthesis?", { useCache: false })).cache.status).toBe("bypass");
    await settingsPatch(request("/api/settings", { method: "PATCH", body: { cacheEnabled: false } }));
    expect((await ask("What is photosynthesis?")).cache.status).toBe("bypass");
  });

  it("does not store answers that were cut off", async () => {
    answer = () => json(bodies.openai("Half an ans", { status: "incomplete" }));
    expect(await ask("What is photosynthesis?")).toMatchObject({ truncated: true, cache: { stored: false } });
  });

  it("still answers, and still matches exact prompts, when embedding fails", async () => {
    mock = mockProviders({
      [OPENAI_CHAT]: () => json(bodies.openai("Plain")),
      [OPENAI_EMBED]: () => json({ error: {} }, 401),
    });
    const first = await ask("What is photosynthesis?");
    expect(first.warnings.join()).toMatch(/Semantic lookup was skipped/);
    expect((await ask("What is photosynthesis?")).cache.status).toBe("exact_hit");
  });

  it("stores one entry when identical prompts arrive together", async () => {
    await Promise.all([1, 2, 3].map(() => ask("What is photosynthesis?")));
    expect((await read<CacheEntriesResponse>(await entries(request("/api/cache/entries")))).total).toBe(1);
  });
});

describe("POST /api/chat errors", () => {
  const fail = async (body: unknown, status: number) =>
    (await read<ApiErrorBody>(await chat(request("/api/chat", { body })), status)).error;

  it("explains invalid input", async () => {
    expect((await fail({ prompt: "" }, 400)).code).toBe("invalid_request");
    expect((await fail("{not json", 400)).message).toMatch(/not valid JSON/);
    const unknown = await fail({ prompt: "Hi", provider: "openai", model: "gpt-1" }, 400);
    expect(unknown.details).toMatchObject({ availableModels: expect.arrayContaining(["gpt-6.2-sol"]) });
  });
  it("names a provider without a key", async () => {
    expect(await fail({ prompt: "Hi", provider: "groq" }, 503)).toMatchObject({ code: "provider_not_configured", provider: "groq" });
  });
  it("logs provider failures without leaking details", async () => {
    answer = () => json({ error: { message: "Incorrect API key provided: sk-secret123456" } }, 401);
    const error = await fail({ prompt: "Hi", provider: "openai" }, 502);
    expect(JSON.stringify(error)).not.toContain("sk-secret");
    const data = await read<AnalyticsResponse>(await analytics(request("/api/analytics?range=24h")));
    expect(data.recent[0]).toMatchObject({ status: "error", errorCode: "provider_auth" });
    expect(data.models.find((m) => m.kind === "chat")).toMatchObject({ requests: 1, failed: 1, succeeded: 0 });
  });
  it("limits requests per client", async () => {
    vi.stubEnv("RATE_LIMIT_PER_MINUTE", "2");
    const send = () => chat(request("/api/chat", { body: { prompt: "Hi", provider: "openai" }, headers: { "x-forwarded-for": "9.9.9.9" } }));
    await read(await send());
    await read(await send());
    const limited = await send();
    expect(limited.headers.get("retry-after")).toBe("60");
    await read(limited, 429);
  });
  it("reports a fallback in the response", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    answer = () => json({ error: {} }, 401);
    const result = await ask("Hi", { allowFallback: true });
    expect(result).toMatchObject({ provider: "anthropic", requestedProvider: "openai", fallback: { from: "openai" } });
  });
});

describe("cache management and statistics", () => {
  it("ranks stored prompts without counting a hit", async () => {
    await ask("What is photosynthesis?");
    const result = await read<CacheSearchResponse>(
      await search(request("/api/cache/search", { body: { prompt: "Photosynthesis is what kind of band name?" } })),
    );
    expect(result.matches[0]).toMatchObject({ prompt: "What is photosynthesis?", aboveThreshold: false });
    const list = await read<CacheEntriesResponse>(await entries(request("/api/cache/entries")));
    expect(list.entries[0]!.hitCount).toBe(0);
  });

  it("counts hits, misses, rate and savings", async () => {
    await ask("What is photosynthesis?");
    await ask("What is photosynthesis?");
    await ask("Explain photosynthesis to me");
    for (const query of ["range=24h&tz=Asia/Calcutta", "range=30d&tz=America/New_York"]) {
      const s = await read<CacheStatsResponse>(await stats(request(`/api/cache/stats?${query}`)));
      expect(s.entries).toEqual({ total: 1, active: 1, expired: 0, embeddings: 1 });
      expect(s.totals).toMatchObject({ exactHits: 1, semanticHits: 1, misses: 1, hits: 2 });
      expect(s.totals.hitRate).toBeCloseTo(2 / 3, 10);
      expect(s.totals.avgSemanticSimilarity).toBeCloseTo(0.95, 5);
      expect(s.totals.costAvoidedUsd).toBeCloseTo((2 * (12 * 2 + 34 * 10)) / 1e6, 8);
      expect(s.series.reduce((n, b) => n + b.exactHits + b.semanticHits + b.misses, 0)).toBe(3);
      expect(s.series.at(-1)!.misses).toBe(1);
    }
  });

  it("reports nothing rather than zero before the first lookup", async () => {
    const s = await read<CacheStatsResponse>(await stats(request("/api/cache/stats?range=7d")));
    expect(s.totals).toMatchObject({ hitRate: null, avgSemanticSimilarity: null, avgLatencyMs: null });
    expect(s.series).toHaveLength(7);
  });

  it("searches text literally, filters, deletes, cleans up and clears", async () => {
    await ask("What is photosynthesis?");
    await ask("Is 100% certain possible?");
    await ask("Unrelated question");
    const find = async (query: string) => (await read<CacheEntriesResponse>(await entries(request(`/api/cache/entries?${query}`)))).entries;
    expect(await find(`q=${encodeURIComponent("100%")}`)).toHaveLength(1);
    expect(await find("provider=groq")).toHaveLength(0);
    const [target] = await find("q=photosynthesis");
    const remove = (id: string) => deleteEntry(request(`/api/cache/entries/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
    await read(await remove(target!.id));
    await read(await remove(target!.id), 404);
    await read(await remove("nope"), 400);

    await database.db.query("UPDATE cache_entries SET expires_at = now() - interval '1 hour' WHERE original_prompt = 'Unrelated question'");
    expect(await find("status=expired")).toHaveLength(1);
    expect(await read(await cleanup(request("/api/cache/cleanup", { method: "POST" })))).toEqual({ deleted: 1 });
    await read(await clear(request("/api/cache/clear", { method: "DELETE", body: {} })), 400);
    expect(await read(await clear(request("/api/cache/clear", { method: "DELETE", body: { confirm: "CLEAR" } })))).toEqual({ deleted: 1 });
  });

  it("rejects an unknown time zone", async () => {
    await read(await stats(request("/api/cache/stats?tz=Mars/Base")), 400);
  });
});

describe("settings", () => {
  it("saves and reloads", async () => {
    await settingsPatch(request("/api/settings", { method: "PATCH", body: { cacheTtlSeconds: 60, fallbackEnabled: true } }));
    const { settings, persistent } = await read<SettingsResponse>(await settingsGet(request("/api/settings")));
    expect(persistent).toBe(true);
    expect(settings).toMatchObject({ cacheTtlSeconds: 60, fallbackEnabled: true, similarityThreshold: 0.9 });
  });
  it("refuses a default model of another provider", async () => {
    await read(await settingsPatch(request("/api/settings", { method: "PATCH", body: { defaultProvider: "groq", defaultModel: "gpt-6-luna" } })), 400);
  });
});

describe("without a working database", () => {
  it("still chats, and says nothing was cached", async () => {
    setTestDatabase(null);
    const result = await ask("What is photosynthesis?");
    expect(result.cache).toMatchObject({ status: "bypass", stored: false });
    expect(result.warnings.join()).toMatch(/No database/);
    const error = (await read<ApiErrorBody>(await stats(request("/api/cache/stats")), 503)).error;
    expect(error.code).toBe("database_not_configured");
    expect((await read<HealthResponse>(await health(request("/api/health")))).semanticCache).toBe("unavailable");
  });
  it("asks for the migration when tables are missing", async () => {
    const empty = await startDatabase({ migrate: false });
    const h = await read<HealthResponse>(await health(request("/api/health")));
    expect(h.database.state).toBe("schema_missing");
    expect((await ask("Hi")).content).toBe("Answer 1");
    await empty.stop();
  });
});

describe("access control", () => {
  const token = "a-long-enough-admin-token";
  const bearer = { authorization: `Bearer ${token}` };

  it("is open in development without a token", async () => {
    expect(await read(await authGet(request("/api/auth")))).toMatchObject({ open: true, accessRequired: false });
  });
  it("needs the token once one is set, by header or signed cookie", async () => {
    vi.stubEnv("ADMIN_TOKEN", token);
    await read(await entries(request("/api/cache/entries")), 401);
    await read(await chat(request("/api/chat", { body: { prompt: "Hi" } })), 401);
    await read(await entries(request("/api/cache/entries", { headers: bearer })));
    await read(await signIn(request("/api/auth", { body: { token: "wrong" } })), 401);
    const response = await signIn(request("/api/auth", { body: { token } }));
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    await read(await entries(request("/api/cache/entries", { headers: { cookie: cookie.split(";")[0]! } })));
    await read(await entries(request("/api/cache/entries", { headers: { cookie: "gateway_session=9999999999999.forged" } })), 401);
  });
  it("lets a public demo read and chat but not administer", async () => {
    vi.stubEnv("ADMIN_TOKEN", token);
    vi.stubEnv("PUBLIC_DEMO", "true");
    await read(await entries(request("/api/cache/entries")));
    await read(await cleanup(request("/api/cache/cleanup", { method: "POST" })), 401);
    await read(await settingsPatch(request("/api/settings", { method: "PATCH", body: { cacheEnabled: false } })), 401);
  });
  it("stays shut in production without a usable token", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await read<ApiErrorBody>(await chat(request("/api/chat", { body: { prompt: "Hi" } })), 503)).error.code).toBe("access_not_configured");
    vi.stubEnv("ADMIN_TOKEN", "short");
    await read(await cleanup(request("/api/cache/cleanup", { method: "POST", headers: { authorization: "Bearer short" } })), 503);
  });
  it("never returns keys", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-very-secret-value");
    const text = JSON.stringify([
      await read<ProvidersResponse>(await providers(request("/api/providers"))),
      await read(await settingsGet(request("/api/settings"))),
      await read(await health(request("/api/health"))),
    ]);
    expect(text).not.toContain("very-secret");
    expect(axis()).toHaveLength(1536);
  });
});
