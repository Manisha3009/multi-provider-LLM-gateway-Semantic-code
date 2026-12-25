import { listEntries } from "@/lib/cache/repository";
import { requireDatabase } from "@/lib/database/client";
import { requireAccess } from "@/lib/utils/auth";
import { handler, parseQuery } from "@/lib/utils/http";
import { entriesQuerySchema } from "@/lib/validation/schemas";

export const GET = handler(async (request) => {
  requireAccess(request);
  const filter = parseQuery(request, entriesQuerySchema);
  return Response.json(await listEntries(requireDatabase(), filter));
});
