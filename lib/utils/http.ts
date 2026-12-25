import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { GatewayError } from "@/lib/errors";
import type { ApiErrorBody } from "@/types";

const MAX_BODY_BYTES = 512 * 1024;

export function errorResponse(raw: unknown): NextResponse<ApiErrorBody> {
  const error = raw instanceof GatewayError ? raw : new GatewayError("internal_error", "Something went wrong in the gateway.");
  if (!(raw instanceof GatewayError)) console.error("[api]", raw);
  const { code, message, retryable, provider, details } = error;
  return NextResponse.json(
    { error: { code, message, retryable, ...(provider ? { provider } : {}), ...(details !== undefined ? { details } : {}) } },
    {
      status: error.status,
      headers: error.retryAfterMs ? { "Retry-After": String(Math.ceil(error.retryAfterMs / 1000)) } : undefined,
    },
  );
}

/** Wraps a route handler so every failure leaves as the same JSON shape. */
export function handler<A extends unknown[]>(work: (request: Request, ...args: A) => Promise<Response>) {
  return async (request: Request, ...args: A): Promise<Response> => {
    try {
      const response = await work(request, ...args);
      response.headers.set("Cache-Control", "no-store");
      return response;
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issues = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  const first = issues[0];
  throw new GatewayError("invalid_request", first?.field ? `${first.field}: ${first.message}` : (first?.message ?? "Invalid request"), {
    status: 400,
    details: issues,
  });
}

export async function parseBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) {
    throw new GatewayError("invalid_request", "The request body is too large.", { status: 413 });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GatewayError("invalid_request", "The request body is not valid JSON.", { status: 400 });
  }
  return parse(schema, json);
}

export function parseQuery<T extends z.ZodType>(request: Request, schema: T): z.output<T> {
  const params = new URL(request.url).searchParams;
  return parse(schema, Object.fromEntries([...params].filter(([, value]) => value !== "")));
}
