import "server-only";
import { FinishReason, GoogleGenAI } from "@google/genai";
import { env, providerKey } from "@/lib/env";
import { GatewayError } from "@/lib/errors";
import type { ProviderAdapter } from "./types";

export const googleClient = () =>
  new GoogleGenAI({
    apiKey: providerKey("google"),
    httpOptions: { baseUrl: env("GOOGLE_GEMINI_BASE_URL"), retryOptions: { attempts: 1 } },
  });

const REFUSALS = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.BLOCKLIST,
  FinishReason.SPII,
  FinishReason.RECITATION,
]);

export const googleAdapter: ProviderAdapter = {
  id: "google",
  async generate({ model, messages, system, maxOutputTokens }, signal) {
    const response = await googleClient().models.generateContent({
      model,
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      config: { abortSignal: signal, maxOutputTokens, ...(system ? { systemInstruction: system } : {}) },
    });
    const finish = response.candidates?.[0]?.finishReason;
    if (response.promptFeedback?.blockReason || (finish && REFUSALS.has(finish))) {
      throw new GatewayError("provider_refused", "Gemini declined to answer this prompt.", {
        provider: "google",
        status: 422,
      });
    }
    const usage = response.usageMetadata;
    return {
      text: response.text ?? "",
      // Thinking tokens are reported apart from the answer but billed as output.
      usage:
        usage?.promptTokenCount !== undefined
          ? {
              inputTokens: usage.promptTokenCount,
              outputTokens: (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0),
            }
          : null,
      truncated: finish === FinishReason.MAX_TOKENS,
    };
  },
  async ping(signal) {
    await googleClient().models.list({ config: { pageSize: 1, abortSignal: signal } });
  },
};
