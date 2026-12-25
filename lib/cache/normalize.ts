import { createHash } from "node:crypto";

/**
 * Makes trivially different spellings of a prompt equal: Unicode form, letter
 * case, repeated whitespace and closing punctuation. Prompts holding a code
 * block keep case and whitespace, because both can change what code means.
 */
export function normalizePrompt(prompt: string): string {
  const text = prompt.normalize("NFC").trim();
  if (text.includes("```")) return text;
  const folded = text.replace(/\s+/g, " ").toLowerCase();
  return folded.replace(/[\s.!?]+$/, "") || folded;
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Answers given under different system instructions must not be mixed. */
export const scopeHash = (system: string | undefined): string => (system ? sha256(system.trim()) : "");
