import { lastCalls } from "@/lib/analytics/queries";
import { getDatabase } from "@/lib/database/client";
import { environmentSettings, loadSettings } from "@/lib/database/settings";
import { EMBEDDING_DIMENSIONS, embeddingConfig } from "@/lib/embeddings";
import { PROVIDER_ENV } from "@/lib/env";
import { isConfigured } from "@/lib/providers";
import { CATALOG, listModels } from "@/lib/providers/catalog";
import { requireAccess } from "@/lib/utils/auth";
import { handler } from "@/lib/utils/http";
import { PROVIDER_IDS, type ProvidersResponse } from "@/types";

export const GET = handler(async (request) => {
  requireAccess(request);
  const db = getDatabase();
  // Provider setup must stay visible while the database is still being set up.
  const [settings, calls] = await Promise.all([
    loadSettings(db).catch(() => environmentSettings()),
    db ? lastCalls(db).catch(() => null) : null,
  ]);
  const embedding = embeddingConfig();
  const body: ProvidersResponse = {
    providers: PROVIDER_IDS.map((id) => ({
      id,
      name: CATALOG[id].name,
      configured: isConfigured(id),
      envVar: PROVIDER_ENV[id],
      keyUrl: CATALOG[id].keyUrl,
      pricingUrl: CATALOG[id].pricingUrl,
      models: listModels(id, settings.customModels),
      lastCall: calls?.get(id) ?? null,
    })),
    embedding: embedding && { provider: embedding.provider, model: embedding.model, dimensions: EMBEDDING_DIMENSIONS },
  };
  return Response.json(body);
});
