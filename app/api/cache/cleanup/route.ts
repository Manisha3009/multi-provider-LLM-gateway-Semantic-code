import { deleteExpired } from "@/lib/cache/repository";
import { requireDatabase } from "@/lib/database/client";
import { requireAdmin } from "@/lib/utils/auth";
import { handler } from "@/lib/utils/http";

export const POST = handler(async (request) => {
  requireAdmin(request);
  return Response.json({ deleted: await deleteExpired(requireDatabase()) });
});
