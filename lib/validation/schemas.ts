import { z } from "zod";
import { PROVIDER_IDS } from "@/types";

const provider = z.enum(PROVIDER_IDS);
const modelId = z.string().trim().min(1).max(120).regex(/^[\w./:@-]+$/, "Model ids use letters, digits and . / : @ - _");
const prompt = z
  .string()
  .max(20_000, "Prompts are limited to 20,000 characters")
  .refine((v) => v.trim().length > 0, "Enter a prompt");
export const threshold = z.number().min(0.5, "Use at least 0.50").max(1, "Use at most 1.00");

export const chatSchema = z.strictObject({
  prompt,
  provider: provider.optional(),
  model: modelId.optional(),
  /** Earlier turns. Sending any makes the request skip the cache. */
  history: z
    .array(z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(60_000) }))
    .max(40)
    .refine((h) => h.reduce((n, m) => n + m.content.length, 0) <= 100_000, "The conversation is too long")
    .refine((h) => h.length === 0 || (h[0]?.role === "user" && h.at(-1)?.role === "assistant"), "history must start with a user turn and end with an assistant turn")
    .default([]),
  system: z.string().trim().max(8_000).optional(),
  maxOutputTokens: z.int().min(16).max(16_000).default(8_192),
  useCache: z.boolean().default(true),
  /** Overrides the saved setting for this request. */
  allowFallback: z.boolean().optional(),
});
export type ChatInput = z.infer<typeof chatSchema>;

export const cacheSearchSchema = z.strictObject({
  prompt,
  provider: provider.optional(),
  model: modelId.optional(),
  threshold: threshold.optional(),
  limit: z.int().min(1).max(20).default(5),
});

export const settingsSchema = z.strictObject({
  cacheEnabled: z.boolean(),
  similarityThreshold: threshold,
  cacheTtlSeconds: z.int().min(0).max(31_536_000),
  cacheScope: z.enum(["model", "any"]),
  fallbackEnabled: z.boolean(),
  defaultProvider: provider,
  defaultModel: modelId,
  customModels: z
    .array(
      z.strictObject({
        provider,
        id: modelId,
        input: z.number().min(0).max(10_000),
        output: z.number().min(0).max(10_000),
      }),
    )
    .max(50)
    .refine((list) => new Set(list.map((m) => `${m.provider}:${m.id}`)).size === list.length, "Each model can be listed once per provider"),
});
export const settingsPatchSchema = settingsSchema.partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");



export const entriesQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  provider: provider.optional(),
  status: z.enum(["all", "active", "expired"]).default("all"),
  sort: z.enum(["newest", "hits", "expiry"]).default("newest"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const analyticsQuerySchema = z.object({
  range: z.enum(["24h", "7d", "30d"]).default("7d"),
  tz: z
    .string()
    .max(64)
    .default("UTC")
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Unknown time zone"),
});

export const uuidSchema = z.uuid("Not a valid id");
export const clearCacheSchema = z.strictObject({ confirm: z.literal("CLEAR", { error: 'Send {"confirm":"CLEAR"}' }) });
export const providerTestSchema = z.strictObject({ provider });
export const signInSchema = z.strictObject({ token: z.string().min(1).max(500) });
