import "server-only";
import Groq from "groq-sdk";
import { providerKey } from "@/lib/env";
import type { ProviderAdapter } from "./types";

const client = () => new Groq({ apiKey: providerKey("groq"), maxRetries: 0 });

export const groqAdapter: ProviderAdapter = {
  id: "groq",
  async generate({ model, messages, system, maxOutputTokens }, signal) {
    const response = await client().chat.completions.create(
      {
        model,
        messages: [
          ...(system ? [{ role: "system" as const, content: system }] : []),
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        max_completion_tokens: maxOutputTokens,
      },
      { signal },
    );
    const choice = response.choices[0];
    return {
      text: choice?.message.content ?? "",
      usage: response.usage
        ? { inputTokens: response.usage.prompt_tokens, outputTokens: response.usage.completion_tokens }
        : null,
      truncated: choice?.finish_reason === "length",
    };
  },
  async ping(signal) {
    await client().models.list({ signal });
  },
};
