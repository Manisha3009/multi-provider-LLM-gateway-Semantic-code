import type { ProviderId } from "@/types";

export type ErrorCode =
  | "invalid_request"
  | "unauthorized"
  | "not_found"
  | "gateway_rate_limited"
  | "access_not_configured"
  | "database_not_configured"
  | "database_unreachable"
  | "database_schema_missing"
  | "database_error"
  | "embedding_not_configured"
  | "provider_not_configured"
  | "provider_auth"
  | "provider_quota"
  | "provider_rate_limited"
  | "provider_timeout"
  | "provider_unavailable"
  | "provider_model_not_found"
  | "provider_rejected"
  | "provider_refused"
  | "provider_empty_response"
  | "internal_error";

interface Options {
  status?: number;
  retryable?: boolean;
  retryAfterMs?: number;
  provider?: ProviderId;
  details?: unknown;
}

/** The only error type whose message is shown to API callers. */
export class GatewayError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly provider?: ProviderId;
  readonly details?: unknown;
  /** Calls made before giving up, set by withRetry. */
  attempts = 1;

  constructor(code: ErrorCode, message: string, options: Options = {}) {
    super(message);
    this.name = "GatewayError";
    this.code = code;
    this.status = options.status ?? 500;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.provider = options.provider;
    this.details = options.details;
  }
}
