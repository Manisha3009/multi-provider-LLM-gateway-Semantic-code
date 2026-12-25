import { getDatabase, requireDatabase } from "@/lib/database/client";
import { environmentSettings, loadSettings, saveSettings } from "@/lib/database/settings";
import { GatewayError } from "@/lib/errors";
import { listModels } from "@/lib/providers/catalog";
import { requireAccess, requireAdmin } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { settingsPatchSchema } from "@/lib/validation/schemas";
import type { SettingsResponse } from "@/types";

export const GET = handler(async (request) => {
  requireAccess(request);
  const db = getDatabase();
  const saved = db ? await loadSettings(db).catch(() => null) : null;
  return Response.json({ settings: saved ?? environmentSettings(), persistent: saved !== null } satisfies SettingsResponse);
});

export const PATCH = handler(async (request) => {
  requireAdmin(request);
  const patch = await parseBody(request, settingsPatchSchema);
  const db = requireDatabase();
  const settings = { ...(await loadSettings(db)), ...patch };
  if (!listModels(settings.defaultProvider, settings.customModels).some((m) => m.id === settings.defaultModel)) {
    throw new GatewayError("invalid_request", "The default model does not belong to the default provider.", { status: 400 });
  }
  await saveSettings(db, settings);
  return Response.json({ settings, persistent: true } satisfies SettingsResponse);
});
