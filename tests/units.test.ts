import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { buckets } from "@/lib/analytics/buckets";
import { estimateCost } from "@/lib/analytics/pricing";
import { normalizePrompt, scopeHash } from "@/lib/cache/normalize";
import { chooseMatch, cosineSimilarity, sameNumbers } from "@/lib/cache/similarity";
import { environmentSettings } from "@/lib/database/settings";
import { listModels } from "@/lib/providers/catalog";
import { safeMessage } from "@/lib/providers/errors";
import { estimateTokens } from "@/lib/utils/tokens";
import { chatSchema, settingsPatchSchema } from "@/lib/validation/schemas";

describe("prompt normalization", () => {
  it("treats case, spacing and closing punctuation as the same prompt", () => {
    expect(normalizePrompt("  What is\n  AI? ")).toBe("what is ai");
    expect(normalizePrompt("what is AI")).toBe("what is ai");
  });
  it("leaves code blocks alone", () => {
    const code = "Fix:\n```py\nif A:\n    b()\n```";
    expect(normalizePrompt(code)).toBe(code);
  });
  it("keeps prompts made only of punctuation", () => expect(normalizePrompt("???")).toBe("???"));
  it("separates system instructions", () => {
    expect(scopeHash(undefined)).toBe("");
    expect(scopeHash("Be brief")).not.toBe(scopeHash("Be thorough"));
  });
});

describe("similarity", () => {
  it("computes cosine similarity", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 10);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(-1);
    expect(cosineSimilarity([1, 1], [1, 0])).toBeCloseTo(Math.SQRT1_2, 10);
  });
  it("refuses vectors it cannot compare", () => {
    expect(() => cosineSimilarity([1], [1, 2])).toThrow(RangeError);
    expect(() => cosineSimilarity([0, 0], [1, 2])).toThrow(RangeError);
  });
  it("accepts a score equal to the threshold and rejects one below it", () => {
    expect(chooseMatch("a", [{ prompt: "b", similarity: 0.9 }], 0.9).match?.prompt).toBe("b");
    const { match, nearest } = chooseMatch("a", [{ prompt: "b", similarity: 0.8999 }], 0.9);
    expect(match).toBeNull();
    expect(nearest?.rejectedBecause).toMatch(/below the threshold/);
  });
  it("never matches prompts whose numbers differ", () => {
    expect(sameNumbers("convert 5 km", "5 km, converted")).toBe(true);
    const { match, nearest } = chooseMatch("convert 5 km", [{ prompt: "convert 7 km", similarity: 0.99 }], 0.9);
    expect(match).toBeNull();
    expect(nearest?.rejectedBecause).toMatch(/numbers/);
  });
});

describe("cost estimates", () => {
  it("prices input and output tokens per million", () => {
    expect(estimateCost({ input: 2, output: 10 }, 1_000_000, 500_000)).toBe(7);
    expect(estimateCost({ input: 0, output: 0 }, 1000, 1000)).toBe(0);
  });
  it("gives no number when no price is configured", () => expect(estimateCost(null, 10, 10)).toBeNull());
  it("estimates tokens at about four characters each", () => expect(estimateTokens("12345678")).toBe(2));
  it("applies scheduled prices from their start date", () => {
    const flash = (day: string) => listModels("google", [], new Date(day)).find((m) => m.id === "gemini-3.8-flash")?.price;
    expect(flash("2026-12-31T12:00:00Z")).toEqual({ input: 0.75, output: 3.75 });
    expect(flash("2027-01-01T00:00:00Z")).toEqual({ input: 1.5, output: 7.5 });
  });
  it("lets settings override a price and add a model", () => {
    const models = listModels("groq", [
      { provider: "groq", id: "openai/gpt-oss-20b", input: 9, output: 9 },
      { provider: "groq", id: "new/model", input: 1, output: 2 },
      { provider: "openai", id: "elsewhere", input: 1, output: 2 },
    ]);
    expect(models.find((m) => m.id === "openai/gpt-oss-20b")?.price).toEqual({ input: 9, output: 9 });
    expect(models.find((m) => m.id === "new/model")?.custom).toBe(true);
    expect(models.some((m) => m.id === "elsewhere")).toBe(false);
  });
});

describe("time buckets", () => {
  const at = Date.parse("2026-12-24T20:10:00Z");
  it("starts days at local midnight, under both names of a zone", () => {
    for (const tz of ["Asia/Kolkata", "Asia/Calcutta"]) {
      const week = buckets("7d", tz, at);
      expect(week).toHaveLength(7);
      expect(week.at(-1)).toMatchObject({ start: new Date("2026-12-24T18:30:00Z"), label: "2026-12-25T00:00" });
    }
  });
  it("starts hours on the local hour", () => {
    expect(buckets("24h", "Asia/Kolkata", at).at(-1)).toMatchObject({ start: new Date("2026-12-24T19:30:00Z"), label: "2026-12-25T01:00" });
  });
  it("leaves no gap when the clocks change", () => {
    const month = buckets("30d", "America/New_York", Date.parse("2026-11-10T12:00:00Z"));
    month.slice(1).forEach((b, i) => expect(b.start).toEqual(month[i]!.end));
    expect(month.some((b) => b.end.getTime() - b.start.getTime() === 25 * 3_600_000)).toBe(true);
  });
});

describe("validation", () => {
  const ok = (value: unknown) => chatSchema.safeParse(value).success;
  it("accepts a plain prompt and fills defaults", () => {
    expect(chatSchema.parse({ prompt: "Hi" })).toMatchObject({ history: [], useCache: true });
  });
  it.each([
    ["an empty prompt", { prompt: "   " }],
    ["a missing prompt", {}],
    ["an oversized prompt", { prompt: "x".repeat(20_001) }],
    ["an unknown provider", { prompt: "Hi", provider: "acme" }],
    ["an unknown field", { prompt: "Hi", temprature: 1 }],
    ["a history that ends with the user", { prompt: "Hi", history: [{ role: "user", content: "a" }] }],
  ])("rejects %s", (_, value) => expect(ok(value)).toBe(false));
  it("keeps the threshold in range", () => {
    expect(settingsPatchSchema.safeParse({ similarityThreshold: 1.2 }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({}).success).toBe(false);
  });
});

describe("configuration", () => {
  it("defaults to a threshold of 0.90 and the first configured provider", () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    expect(environmentSettings()).toMatchObject({ similarityThreshold: 0.9, defaultProvider: "groq", fallbackEnabled: false });
  });
  it("ignores invalid values", () => {
    vi.stubEnv("SIMILARITY_THRESHOLD", "high");
    vi.stubEnv("DEFAULT_PROVIDER", "acme");
    vi.stubEnv("DEFAULT_MODEL", "nope");
    expect(environmentSettings()).toMatchObject({ similarityThreshold: 0.9, defaultProvider: "openai", defaultModel: "gpt-6.2-sol" });
  });
  it("hides key-shaped text in provider messages", () => {
    expect(safeMessage("Incorrect API key provided: sk-proj-abc***xyz.")).not.toContain("sk-proj");
  });
  it("keeps schema.sql equal to the migrations", () => {
    expect(readFileSync("database/migrations/0001_initial_schema.sql", "utf8")).toBe(readFileSync("database/schema.sql", "utf8"));
  });
});
