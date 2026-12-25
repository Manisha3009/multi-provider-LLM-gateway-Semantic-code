import { providerAnalytics } from "@/lib/analytics/queries";
import { requireDatabase } from "@/lib/database/client";
import { requireAccess } from "@/lib/utils/auth";
import { handler, parseQuery } from "@/lib/utils/http";
import { analyticsQuerySchema } from "@/lib/validation/schemas";

export const GET = handler(async (request) => {
  requireAccess(request);
  const { range, tz } = parseQuery(request, analyticsQuerySchema);
  return Response.json(await providerAnalytics(requireDatabase(), range, tz));
});
