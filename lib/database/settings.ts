import "server-only";
import { z } from "zod";
import { env, envNumber } from "@/lib/env";
import { configuredProviders } from "@/lib/providers";
import { defaultModelOf, listModels } from "@/lib/providers/catalog";
import { settingsSchema } from "@/lib/validation/schemas";
import { PROVIDER_IDS, type AppSettings } from "@/types";
import type { Queryable } from "./client";

/** Values from the environment, used until something is saved on the Settings page. */
export function environmentSettings(): AppSettings {
  const wanted = z.enum(PROVIDER_IDS).safeParse(env("DEFAULT_PROVIDER")?.toLowerCase());
  const defaultProvider = wanted.success ? wanted.data : (configuredProviders()[0] ?? "openai");
  const model = env("DEFAULT_MODEL");
  const known = model && listModels(defaultProvider, []).some((m) => m.id === model);
  return {
    cacheEnabled: true,
    similarityThreshold: envNumber("SIMILARITY_THRESHOLD", 0.9, 0.5, 1),
    cacheTtlSeconds: Math.round(envNumber("CACHE_TTL_SECONDS", 86_400, 0, 31_536_000)),
    cacheScope: "model",
    fallbackEnabled: false,
    defaultProvider,
    defaultModel: known ? model : defaultModelOf(defaultProvider),
    customModels: [],
  };
}

/** Saved settings over environment defaults. A stored value that no longer validates is ignored. */
export async function loadSettings(db: Queryable | null): Promise<AppSettings> {
  const settings = environmentSettings();
  if (!db) return settings;
  const { rows } = await db.query<{ key: string; value: unknown }>("SELECT key, value FROM application_settings");
  const saved = new Map(rows.map((row) => [row.key, row.value]));
  const merged: Record<string, unknown> = { ...settings };
  for (const [key, schema] of Object.entries(settingsSchema.shape)) {
    const parsed = (schema as z.ZodType).safeParse(saved.get(key));
    if (saved.has(key) && parsed.success) merged[key] = parsed.data;
  }
  const result = merged as unknown as AppSettings;
  if (!listModels(result.defaultProvider, result.customModels).some((m) => m.id === result.defaultModel)) {
    result.defaultModel = defaultModelOf(result.defaultProvider);
  }
  return result;
}

export async function saveSettings(db: Queryable, settings: AppSettings): Promise<void> {
  await db.query(
    `INSERT INTO application_settings (key, value, updated_at)
     SELECT key, value, now() FROM jsonb_each($1::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(settings)],
  );
}
