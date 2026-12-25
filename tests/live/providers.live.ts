import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cosineSimilarity } from "@/lib/cache/similarity";
import { embed, embeddingConfig } from "@/lib/embeddings";
import { adapters, isConfigured } from "@/lib/providers";
import { defaultModelOf } from "@/lib/providers/catalog";
import { withRetry } from "@/lib/providers/retry";
import { PROVIDER_IDS } from "@/types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const deadline = () => Date.now() + 80_000;

describe("real providers (only those with a key)", () => {
  for (const id of PROVIDER_IDS) {
    it.skipIf(!isConfigured(id))(`${id} answers with ${defaultModelOf(id)}`, async () => {
      const { value } = await withRetry(
        id,
        (signal) =>
          adapters[id].generate(
            { model: defaultModelOf(id), messages: [{ role: "user", content: "Reply with the single word: pong" }], maxOutputTokens: 1024 },
            signal,
          ),
        { maxRetries: 1, timeoutMs: 60_000, deadline: deadline() },
      );
      expect(value.text.toLowerCase()).toContain("pong");
      expect(value.usage?.outputTokens).toBeGreaterThan(0);
    });
  }

  it.skipIf(!embeddingConfig())("embeddings place a paraphrase above an unrelated prompt", async () => {
    const vector = async (text: string) => (await embed(text, embeddingConfig()!, deadline())).vector;
    const [base, paraphrase, unrelated] = [
      await vector("how do i reset my password"),
      await vector("what are the steps to change a forgotten password"),
      await vector("best pasta recipe for winter"),
    ];
    const near = cosineSimilarity(base, paraphrase);
    const far = cosineSimilarity(base, unrelated);
    console.log(`paraphrase ${near.toFixed(3)}, unrelated ${far.toFixed(3)}. Use these to judge your threshold.`);
    expect(near).toBeGreaterThan(far);
  });
});
