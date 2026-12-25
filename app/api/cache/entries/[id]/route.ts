import { deleteEntry } from "@/lib/cache/repository";
import { requireDatabase } from "@/lib/database/client";
import { GatewayError } from "@/lib/errors";
import { requireAdmin } from "@/lib/utils/auth";
import { handler, parse } from "@/lib/utils/http";
import { uuidSchema } from "@/lib/validation/schemas";

export const DELETE = handler(async (request, { params }: { params: Promise<{ id: string }> }) => {
  requireAdmin(request);
  const id = parse(uuidSchema, (await params).id);
  if (!(await deleteEntry(requireDatabase(), id))) {
    throw new GatewayError("not_found", "This cache entry no longer exists.", { status: 404 });
  }
  return Response.json({ deleted: 1 });
});
