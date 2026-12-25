import { vi } from "vitest";
import { EMBEDDING_DIMENSIONS } from "@/lib/embeddings";

export interface Call {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

export type Reply = { status?: number; json: unknown; headers?: Record<string, string> } | "network-error" | "hang";
type Responder = (call: Call, count: number) => Reply;

export const json = (body: unknown, status = 200, headers?: Record<string, string>): Reply => ({ json: body, status, headers });

/** Response bodies in the shape each provider documents. */
export const bodies = {
  openai: (text: string, extra: object = {}) => ({
    id: "resp_1", object: "response", status: "completed", model: "gpt-6.2-sol",
    output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }],
    usage: { input_tokens: 12, output_tokens: 34, total_tokens: 46 },
    ...extra,
  }),
  anthropic: (text: string, extra: object = {}) => ({
    id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason: "end_turn", stop_sequence: null,
    content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text }],
    usage: { input_tokens: 10, output_tokens: 20 },
    ...extra,
  }),
  google: (text: string, extra: object = {}) => ({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 9, thoughtsTokenCount: 5, totalTokenCount: 22 },
    ...extra,
  }),
  groq: (text: string, extra: object = {}) => ({
    id: "c", object: "chat.completion", created: 1, model: "openai/gpt-oss-120b",
    choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
    usage: { prompt_tokens: 7, completion_tokens: 6, total_tokens: 13 },
    ...extra,
  }),
  openaiEmbedding: (vector: number[]) => ({
    object: "list", model: "text-embedding-3-small", data: [{ object: "embedding", index: 0, embedding: vector }],
    usage: { prompt_tokens: 5, total_tokens: 5 },
  }),
};

/** A unit vector whose cosine similarity to `axis()` is exactly `similarity`. */
export function vectorAt(similarity: number): number[] {
  const v = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  v[0] = similarity;
  v[1] = Math.sqrt(1 - similarity ** 2);
  return v;
}
export const axis = () => vectorAt(1);

/** Replaces fetch; the first route whose key is part of the URL answers. */
export function mockProviders(routes: Record<string, Responder>) {
  const calls: Call[] = [];
  const counts = new Map<string, number>();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? new Request(input, init) : null;
    const url = request ? request.url : String(input);
    const text = request ? await request.text() : String(init?.body ?? "");
    const call: Call = { url, headers: request?.headers ?? new Headers(init?.headers), body: text ? JSON.parse(text) : {} };
    calls.push(call);
    const key = Object.keys(routes).find((part) => url.includes(part));
    if (!key) throw new Error(`No mock for ${url}`);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    const reply = routes[key]!(call, count);
    if (reply === "network-error") throw new TypeError("fetch failed");
    if (reply === "hang") {
      const signal = init?.signal ?? request?.signal;
      return new Promise<Response>((_, reject) =>
        signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))),
      );
    }
    return new Response(JSON.stringify(reply.json), {
      status: reply.status ?? 200,
      headers: { "content-type": "application/json", ...reply.headers },
    });
  });
  return { calls, to: (part: string) => calls.filter((c) => c.url.includes(part)) };
}

export const OPENAI_CHAT = "openai.com/v1/responses";
export const OPENAI_EMBED = "openai.com/v1/embeddings";
export const ANTHROPIC = "anthropic.com/v1/messages";
export const GOOGLE_CHAT = ":generateContent";
export const GOOGLE_EMBED = "mbedContent";
export const GROQ = "groq.com/openai/v1/chat/completions";
