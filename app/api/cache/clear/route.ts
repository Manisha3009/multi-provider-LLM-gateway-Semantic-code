import { clearEntries } from "@/lib/cache/repository";
import { requireDatabase } from "@/lib/database/client";
import { requireAdmin } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { clearCacheSchema } from "@/lib/validation/schemas";

export const DELETE = handler(async (request) => {
  requireAdmin(request);
  await parseBody(request, clearCacheSchema);
  return Response.json({ deleted: await clearEntries(requireDatabase()) });
});
