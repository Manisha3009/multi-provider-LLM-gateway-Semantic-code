import { getDatabase } from "@/lib/database/client";
import { runChat } from "@/lib/routing/gateway";
import { requireAccess } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { clientHash, enforceRateLimit } from "@/lib/utils/rate-limit";
import { chatSchema } from "@/lib/validation/schemas";

export const maxDuration = 120;

export const POST = handler(async (request) => {
  requireAccess(request);
  const input = await parseBody(request, chatSchema);
  const db = getDatabase();
  const client = clientHash(request);
  await enforceRateLimit(client, db);
  return Response.json(await runChat(input, { db, clientHash: client }));
});
