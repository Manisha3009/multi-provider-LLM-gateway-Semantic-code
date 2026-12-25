import "server-only";
import OpenAI from "openai";
import { providerKey } from "@/lib/env";
import type { ProviderAdapter } from "./types";

// Retries and timeouts are handled once, in withRetry, so the SDK's are off.
const client = () => new OpenAI({ apiKey: providerKey("openai"), maxRetries: 0 });

export const openaiAdapter: ProviderAdapter = {
  id: "openai",
  async generate({ model, messages, system, maxOutputTokens }, signal) {
    const response = await client().responses.create(
      {
        model,
        input: messages.map((m) => ({ role: m.role, content: m.content })),
        ...(system ? { instructions: system } : {}),
        max_output_tokens: maxOutputTokens,
        store: false,
      },
      { signal },
    );
    return {
      text: response.output_text,
      usage: response.usage
        ? { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens }
        : null,
      truncated: response.status === "incomplete",
    };
  },
  async ping(signal) {
    await client().models.list({ signal });
  },
};
