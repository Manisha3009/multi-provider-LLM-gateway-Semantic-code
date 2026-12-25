import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env, isProduction } from "@/lib/env";
import { GatewayError } from "@/lib/errors";
import type { AuthState } from "@/types";

export const SESSION_COOKIE = "gateway_session";
export const SESSION_SECONDS = 12 * 60 * 60;
const MIN_TOKEN_LENGTH = 16;

const digest = (value: string) => createHash("sha256").update(value).digest();
const equal = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const sign = (expires: string, token: string) => createHmac("sha256", token).update(`session:${expires}`).digest("hex");

/** A signed expiry time. Changing ADMIN_TOKEN invalidates every session. */
export function createSession(now = Date.now()): string {
  const expires = String(now + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, env("ADMIN_TOKEN")!)}`;
}

function validSession(value: string | undefined, token: string): boolean {
  const [expires, signature] = value?.split(".") ?? [];
  return Boolean(expires && signature && Number(expires) > Date.now() && equal(signature, sign(expires, token)));
}

function cookie(request: Request, name: string): string | undefined {
  const pair = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

export function checkToken(candidate: string): boolean {
  const token = env("ADMIN_TOKEN");
  return Boolean(token && equal(candidate, token));
}

export function authState(request: Request): AuthState {
  const token = env("ADMIN_TOKEN");
  const misconfigured = isProduction() && (!token || token.length < MIN_TOKEN_LENGTH);
  const open = !token && !isProduction();
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const signedIn =
    !misconfigured && Boolean(token && (validSession(cookie(request, SESSION_COOKIE), token) || (bearer && checkToken(bearer))));
  return { signedIn, open, misconfigured, accessRequired: !open && env("PUBLIC_DEMO")?.toLowerCase() !== "true" };
}

const NOT_SET_UP = new GatewayError(
  "access_not_configured",
  `This deployment has no usable ADMIN_TOKEN. Set one of at least ${MIN_TOKEN_LENGTH} characters and redeploy.`,
  { status: 503 },
);

/** Guards chat and anything that reads stored prompts. */
export function requireAccess(request: Request): void {
  const state = authState(request);
  if (state.open || state.signedIn || !state.accessRequired) return;
  if (state.misconfigured) throw NOT_SET_UP;
  throw new GatewayError("unauthorized", "Sign in with the admin token to use this gateway.", { status: 401 });
}

/** Guards deleting entries and changing settings. PUBLIC_DEMO does not open these. */
export function requireAdmin(request: Request): void {
  const state = authState(request);
  if (state.open || state.signedIn) return;
  if (state.misconfigured) throw NOT_SET_UP;
  throw new GatewayError("unauthorized", "This action needs the admin token.", { status: 401 });
}
