import type { ModelPrice } from "@/types";

/** Estimated USD for a call, or null when the model has no configured price. */
export function estimateCost(price: ModelPrice | null, inputTokens: number, outputTokens: number): number | null {
  if (!price) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}
