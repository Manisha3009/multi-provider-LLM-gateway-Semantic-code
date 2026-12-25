import type { ProviderId } from "@/types";

/** Display names and chart colours. A provider keeps its colour in every chart. */
export const PROVIDER_STYLE: Record<ProviderId, { name: string; color: string }> = {
  openai: { name: "OpenAI", color: "var(--chart-green)" },
  anthropic: { name: "Claude", color: "var(--chart-amber)" },
  google: { name: "Gemini", color: "var(--chart-violet)" },
  groq: { name: "Groq", color: "var(--chart-rose)" },
};
