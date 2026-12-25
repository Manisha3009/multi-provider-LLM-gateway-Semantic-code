/** Cosine similarity, matching pgvector's `1 - (a <=> b)`. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new RangeError(`Vector lengths differ: ${a.length} and ${b.length}`);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) throw new RangeError("A zero vector has no direction");
  return dot / Math.sqrt(normA * normB);
}

const numbersIn = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).sort().join("|");

/**
 * "Convert 5 km to miles" and "Convert 7 km to miles" embed almost identically
 * but need different answers, so prompts whose numbers differ never match.
 */
export const sameNumbers = (a: string, b: string): boolean => numbersIn(a) === numbersIn(b);

export interface Candidate {
  prompt: string;
  similarity: number;
}

/** Picks the best candidate that may be served; candidates come sorted, best first. */
export function chooseMatch<T extends Candidate>(
  prompt: string,
  candidates: T[],
  threshold: number,
): { match: T | null; nearest: (T & { rejectedBecause: string }) | null } {
  const match = candidates.find((c) => c.similarity >= threshold && sameNumbers(prompt, c.prompt)) ?? null;
  const top = candidates[0];
  if (match || !top) return { match, nearest: null };
  const rejectedBecause =
    top.similarity >= threshold ? "The numbers in the two prompts differ" : "Similarity is below the threshold";
  return { match: null, nearest: { ...top, rejectedBecause } };
}
