import { NextResponse } from "next/server";
import { GatewayError } from "@/lib/errors";
import { isProduction } from "@/lib/env";
import { SESSION_COOKIE, SESSION_SECONDS, authState, checkToken, createSession } from "@/lib/utils/auth";
import { handler, parseBody } from "@/lib/utils/http";
import { clientHash, enforceRateLimit } from "@/lib/utils/rate-limit";
import { signInSchema } from "@/lib/validation/schemas";

export const GET = handler(async (request) => Response.json(authState(request)));

export const POST = handler(async (request) => {
  await enforceRateLimit(`sign-in:${clientHash(request)}`, null);
  const { token } = await parseBody(request, signInSchema);
  if (authState(request).misconfigured || !checkToken(token)) {
    throw new GatewayError("unauthorized", "That token is not correct.", { status: 401 });
  }
  const response = NextResponse.json({ signedIn: true });
  response.cookies.set(SESSION_COOKIE, createSession(), {
    httpOnly: true,
    sameSite: "strict",
    // Browsers accept Secure cookies on http://localhost, so `npm start` works too.
    secure: isProduction(),
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
});

export const DELETE = handler(async () => {
  const response = NextResponse.json({ signedIn: false });
  response.cookies.delete(SESSION_COOKIE);
  return response;
});
