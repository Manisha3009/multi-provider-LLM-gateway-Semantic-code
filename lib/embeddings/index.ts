import "server-only";
import OpenAI from "openai";
import { env, providerKey } from "@/lib/env";
import { GatewayError } from "@/lib/errors";
import { googleClient } from "@/lib/providers/google";
import { withRetry } from "@/lib/providers/retry";
import { estimateTokens } from "@/lib/utils/tokens";

/** Must match vector(1536) in database/schema.sql. */
export const EMBEDDING_DIMENSIONS = 1536;

const MODELS = {
  // USD per million input tokens.
  openai: { model: "text-embedding-3-small", price: 0.02 },
  google: { model: "gemini-embedding-2", price: 0.2 },
} as const;

export interface EmbeddingConfig {
  provider: keyof typeof MODELS;
  model: string;
  price: number;
}

/** The embedding model in use, or null when no key for one is configured. */
export function embeddingConfig(): EmbeddingConfig | null {
  const choice = env("EMBEDDING_PROVIDER")?.toLowerCase() ?? "auto";
  const order: EmbeddingConfig["provider"][] = choice === "openai" || choice === "google" ? [choice] : ["openai", "google"];
  for (const provider of order) {
    if (providerKey(provider)) return { provider, ...MODELS[provider] };
  }
  return null;
}

/** Rejects vectors that would be stored or compared incorrectly. */
export function validateEmbedding(vector: unknown): number[] {
  if (!Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS) {
    const got = Array.isArray(vector) ? vector.length : "none";
    throw new GatewayError("provider_rejected", `Expected ${EMBEDDING_DIMENSIONS} embedding dimensions, got ${got}.`, { status: 502 });
  }
  if (!vector.every((n) => typeof n === "number" && Number.isFinite(n)) || vector.every((n) => n === 0)) {
    throw new GatewayError("provider_rejected", "The embedding contains invalid numbers.", { status: 502 });
  }
  return vector as number[];
}

export interface Embedding {
  vector: number[];
  config: EmbeddingConfig;
  tokens: number;
  tokensEstimated: boolean;
  costUsd: number;
  attempts: number;
}

export async function embed(text: string, config: EmbeddingConfig, deadline: number): Promise<Embedding> {
  const { value, attempts } = await withRetry(
    config.provider,
    async (signal) => {
      if (config.provider === "openai") {
        const response = await new OpenAI({ apiKey: providerKey("openai"), maxRetries: 0 }).embeddings.create(
          { model: config.model, input: text, dimensions: EMBEDDING_DIMENSIONS, encoding_format: "float" },
          { signal },
        );
        return { vector: response.data[0]?.embedding, tokens: response.usage?.prompt_tokens };
      }
      const response = await googleClient().models.embedContent({
        model: config.model,
        // gemini-embedding-2 takes its task as a text prefix instead of a parameter.
        contents: `task: sentence similarity | query: ${text}`,
        config: { outputDimensionality: EMBEDDING_DIMENSIONS, abortSignal: signal },
      });
      return { vector: response.embeddings?.[0]?.values, tokens: undefined };
    },
    { maxRetries: 1, timeoutMs: 10_000, deadline },
  );
  const tokens = value.tokens ?? estimateTokens(text);
  return {
    vector: validateEmbedding(value.vector),
    config,
    tokens,
    tokensEstimated: value.tokens === undefined,
    costUsd: (tokens * config.price) / 1_000_000,
    attempts,
  };
}
