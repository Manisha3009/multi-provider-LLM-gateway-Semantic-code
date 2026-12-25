import "server-only";
import { providerKey } from "@/lib/env";
import { PROVIDER_IDS, type ProviderId } from "@/types";
import { anthropicAdapter } from "./anthropic";
import { googleAdapter } from "./google";
import { groqAdapter } from "./groq";
import { openaiAdapter } from "./openai";
import type { ProviderAdapter } from "./types";

export const adapters: Record<ProviderId, ProviderAdapter> = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  google: googleAdapter,
  groq: groqAdapter,
};

export const isConfigured = (provider: ProviderId) => Boolean(providerKey(provider));
export const configuredProviders = (): ProviderId[] => PROVIDER_IDS.filter(isConfigured);
