import { beforeEach, describe, expect, it, vi } from "vitest";
import { embed, embeddingConfig, validateEmbedding } from "@/lib/embeddings";
import { GatewayError } from "@/lib/errors";
import { adapters } from "@/lib/providers";
import { withRetry } from "@/lib/providers/retry";
import { routeGenerate } from "@/lib/routing/router";
import type { ProviderId } from "@/types";
import {
  ANTHROPIC, GOOGLE_CHAT, GOOGLE_EMBED, GROQ, OPENAI_CHAT, OPENAI_EMBED, axis, bodies, json, mockProviders,
} from "./helpers/providers";

const input = {
  model: "some-model",
  system: "Be brief",
  maxOutputTokens: 256,
  messages: [
    { role: "user" as const, content: "Hi" },
    { role: "assistant" as const, content: "Hello" },
    { role: "user" as const, content: "Why?" },
  ],
};
const signal = () => AbortSignal.timeout(5_000);
const fast = { maxRetries: 2, timeoutMs: 1_000, baseDelayMs: 1 };
const soon = () => Date.now() + 10_000;

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "test-openai");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-anthropic");
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test-google");
  vi.stubEnv("GROQ_API_KEY", "test-groq");
});

describe("adapters send each provider's format and return one shape", () => {
  it("OpenAI", async () => {
    const mock = mockProviders({ [OPENAI_CHAT]: () => json(bodies.openai("Because.")) });
    expect(await adapters.openai.generate(input, signal())).toEqual({
      text: "Because.", usage: { inputTokens: 12, outputTokens: 34 }, truncated: false,
    });
    expect(mock.calls[0]!.headers.get("authorization")).toBe("Bearer test-openai");
    expect(mock.calls[0]!.body).toMatchObject({ model: "some-model", instructions: "Be brief", max_output_tokens: 256, store: false });
    expect(mock.calls[0]!.body.input).toHaveLength(3);
  });

  it("Anthropic, skipping thinking blocks", async () => {
    const mock = mockProviders({ [ANTHROPIC]: () => json(bodies.anthropic("Because.")) });
    expect(await adapters.anthropic.generate(input, signal())).toEqual({
      text: "Because.", usage: { inputTokens: 10, outputTokens: 20 }, truncated: false,
    });
    expect(mock.calls[0]!.headers.get("authorization")).toBe("Bearer test-anthropic");
    expect(mock.calls[0]!.body).toMatchObject({ system: "Be brief", max_tokens: 256 });
  });

  it("Gemini, renaming the assistant role and counting thinking tokens as output", async () => {
    const mock = mockProviders({ [GOOGLE_CHAT]: () => json(bodies.google("Because.")) });
    expect(await adapters.google.generate(input, signal())).toEqual({
      text: "Because.", usage: { inputTokens: 8, outputTokens: 14 }, truncated: false,
    });
    expect((mock.calls[0]!.body.contents as { role: string }[]).map((c) => c.role)).toEqual(["user", "model", "user"]);
    expect(mock.calls[0]!.url).not.toContain("test-google");
  });

  it("Groq, sending the system instruction as a message", async () => {
    const mock = mockProviders({ [GROQ]: () => json(bodies.groq("Because.")) });
    expect(await adapters.groq.generate(input, signal())).toEqual({
      text: "Because.", usage: { inputTokens: 7, outputTokens: 6 }, truncated: false,
    });
    expect((mock.calls[0]!.body.messages as unknown[])[0]).toEqual({ role: "system", content: "Be brief" });
  });

  it("reports missing usage as null", async () => {
    mockProviders({ [GROQ]: () => json(bodies.groq("x", { usage: undefined })) });
    expect((await adapters.groq.generate(input, signal())).usage).toBeNull();
  });

  it("reports answers cut off at the output limit", async () => {
    mockProviders({
      [OPENAI_CHAT]: () => json(bodies.openai("x", { status: "incomplete" })),
      [ANTHROPIC]: () => json(bodies.anthropic("x", { stop_reason: "max_tokens" })),
    });
    expect((await adapters.openai.generate(input, signal())).truncated).toBe(true);
    expect((await adapters.anthropic.generate(input, signal())).truncated).toBe(true);
  });

  it("turns refusals into errors", async () => {
    mockProviders({
      [ANTHROPIC]: () => json(bodies.anthropic("", { stop_reason: "refusal", content: [] })),
      [GOOGLE_CHAT]: () => json({ promptFeedback: { blockReason: "SAFETY" } }),
    });
    await expect(adapters.anthropic.generate(input, signal())).rejects.toMatchObject({ code: "provider_refused" });
    await expect(adapters.google.generate(input, signal())).rejects.toMatchObject({ code: "provider_refused" });
  });
});

describe("provider failures", () => {
  const routes: Record<ProviderId, string> = { openai: OPENAI_CHAT, anthropic: ANTHROPIC, google: GOOGLE_CHAT, groq: GROQ };
  const providers = Object.keys(routes) as ProviderId[];
  const run = (provider: ProviderId, options = {}) =>
    withRetry(provider, (s) => adapters[provider].generate(input, s), { ...fast, deadline: soon(), ...options });

  const cases = providers.flatMap((p) =>
    ([
      [401, "provider_auth"], [404, "provider_model_not_found"], [429, "provider_rate_limited"],
      [500, "provider_unavailable"], [400, "provider_rejected"],
    ] as const).map(([status, code]) => [p, status, code] as const),
  );
  it.each(cases)("%s HTTP %i becomes %s", async (provider, status, code) => {
    mockProviders({ [routes[provider]]: () => json({ error: { message: "bad", code: status } }, status) });
    await expect(run(provider, { maxRetries: 0 })).rejects.toMatchObject({ code, provider });
  });

  it.each(providers)("%s network failures become provider_unavailable", async (provider) => {
    mockProviders({ [routes[provider]]: () => "network-error" });
    await expect(run(provider, { maxRetries: 0 })).rejects.toMatchObject({ code: "provider_unavailable" });
  });

  it.each(providers)("%s timeouts are reported and not retried", async (provider) => {
    const mock = mockProviders({ [routes[provider]]: () => "hang" });
    await expect(run(provider, { timeoutMs: 40 })).rejects.toMatchObject({ code: "provider_timeout", status: 504 });
    expect(mock.calls).toHaveLength(1);
  });

  it("retries temporary failures and then succeeds", async () => {
    const mock = mockProviders({ [OPENAI_CHAT]: (_, n) => (n < 3 ? json({}, 503) : json(bodies.openai("ok"))) });
    const { value, attempts } = await run("openai");
    expect(value.text).toBe("ok");
    expect(attempts).toBe(3);
    expect(mock.calls).toHaveLength(3);
  });

  it("does not retry a bad key or an empty account", async () => {
    const mock = mockProviders({
      [ANTHROPIC]: () => json({ error: {} }, 401),
      [OPENAI_CHAT]: () => json({ error: { code: "insufficient_quota", message: "quota" } }, 429),
    });
    await expect(run("anthropic")).rejects.toMatchObject({ code: "provider_auth" });
    await expect(run("openai")).rejects.toMatchObject({ code: "provider_quota" });
    expect(mock.calls).toHaveLength(2);
  });

  it("waits for Retry-After, and gives up when it is too long", async () => {
    mockProviders({
      [GROQ]: (_, n) => (n === 1 ? json({}, 429, { "retry-after": "0" }) : json(bodies.groq("ok"))),
      [OPENAI_CHAT]: () => json({ error: {} }, 429, { "retry-after": "120" }),
    });
    expect((await run("groq")).attempts).toBe(2);
    await expect(run("openai")).rejects.toMatchObject({ code: "provider_rate_limited", retryAfterMs: 120_000 });
  });

  it("stops at the overall deadline", async () => {
    await expect(run("openai", { deadline: Date.now() - 1 })).rejects.toMatchObject({ code: "provider_timeout" });
  });
});

describe("fallback routing", () => {
  const message = { messages: [{ role: "user" as const, content: "Hi" }], maxOutputTokens: 100 };
  const failing = () =>
    mockProviders({ [OPENAI_CHAT]: () => json({ error: {} }, 401), [ANTHROPIC]: () => json(bodies.anthropic("From Claude")) });

  it("stays with the chosen provider unless allowed", async () => {
    const mock = failing();
    const route = { provider: "openai" as const, model: "gpt-6.2-sol" };
    await expect(routeGenerate(route, message, { allowFallback: false, deadline: soon() })).rejects.toBeInstanceOf(GatewayError);
    expect(mock.to("anthropic")).toHaveLength(0);
  });

  it("names the provider that failed when it does switch", async () => {
    failing();
    const calls: boolean[] = [];
    const result = await routeGenerate(
      { provider: "openai", model: "gpt-6.2-sol" }, message,
      { allowFallback: true, deadline: soon(), onCall: (c) => calls.push(c.success) },
    );
    expect(result).toMatchObject({ provider: "anthropic", fallback: { from: "openai" } });
    expect(calls).toEqual([false, true]);
  });

  it("does not shop around after a refusal", async () => {
    const mock = mockProviders({ [ANTHROPIC]: () => json(bodies.anthropic("", { stop_reason: "refusal", content: [] })) });
    await expect(
      routeGenerate({ provider: "anthropic", model: "claude-opus-5-6" }, message, { allowFallback: true, deadline: soon() }),
    ).rejects.toMatchObject({ code: "provider_refused" });
    expect(mock.calls).toHaveLength(1);
  });
});

describe("embeddings", () => {
  it("asks OpenAI for the stored number of dimensions", async () => {
    const mock = mockProviders({ [OPENAI_EMBED]: () => json(bodies.openaiEmbedding(axis())) });
    const result = await embed("hello", embeddingConfig()!, soon());
    expect(result).toMatchObject({ tokens: 5, tokensEstimated: false });
    expect(result.vector).toHaveLength(1536);
    expect(mock.calls[0]!.body).toMatchObject({ model: "text-embedding-3-small", dimensions: 1536 });
  });

  it("uses Gemini when asked, with an estimated token count", async () => {
    vi.stubEnv("EMBEDDING_PROVIDER", "google");
    mockProviders({ [GOOGLE_EMBED]: () => json({ embedding: { values: axis() }, embeddings: [{ values: axis() }] }) });
    const result = await embed("hello", embeddingConfig()!, soon());
    expect(result).toMatchObject({ tokensEstimated: true, config: { model: "gemini-embedding-2" } });
  });

  it("is unavailable with only Claude or Groq keys", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    expect(embeddingConfig()).toBeNull();
  });

  it("rejects vectors of the wrong size or with invalid values", () => {
    expect(() => validateEmbedding([1, 2, 3])).toThrow(/1536/);
    expect(() => validateEmbedding(undefined)).toThrow();
    expect(() => validateEmbedding(new Array(1536).fill(0))).toThrow();
    expect(() => validateEmbedding([...axis().slice(1), NaN])).toThrow();
  });
});
