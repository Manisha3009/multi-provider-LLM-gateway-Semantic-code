import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { providerKey } from "@/lib/env";
import { GatewayError } from "@/lib/errors";
import type { ProviderAdapter } from "./types";

const client = () => new Anthropic({ apiKey: providerKey("anthropic"), maxRetries: 0 });

export const anthropicAdapter: ProviderAdapter = {
  id: "anthropic",
  async generate({ model, messages, system, maxOutputTokens }, signal) {
    const response = await client().messages.create(
      {
        model,
        max_tokens: maxOutputTokens,
        ...(system ? { system } : {}),
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      },
      { signal },
    );
    // Claude reports a safety refusal as a normal 200. Anthropic's server-side
    // `fallbacks` would answer with another model instead; it is left off
    // because this gateway never changes the model without being asked to.
    if (response.stop_reason === "refusal") {
      throw new GatewayError("provider_refused", "Claude declined to answer this prompt.", {
        provider: "anthropic",
        status: 422,
      });
    }
    return {
      text: response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(""),
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
      truncated: response.stop_reason === "max_tokens" || response.stop_reason === "model_context_window_exceeded",
    };
  },
  async ping(signal) {
    await client().models.list({ limit: 1 }, { signal });
  },
};
