import { afterEach, beforeEach, vi } from "vitest";

const VARIABLES = [
  "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "GROQ_API_KEY", "DATABASE_URL", "ADMIN_TOKEN",
  "PUBLIC_DEMO", "RATE_LIMIT_PER_MINUTE", "DEFAULT_PROVIDER", "DEFAULT_MODEL", "SIMILARITY_THRESHOLD", "CACHE_TTL_SECONDS",
  "EMBEDDING_PROVIDER", "PROVIDER_TIMEOUT_MS", "PROVIDER_MAX_RETRIES", "OPENAI_BASE_URL", "ANTHROPIC_BASE_URL",
  "GROQ_BASE_URL", "GOOGLE_GEMINI_BASE_URL",
];

// Every test starts with an empty configuration and no network.
beforeEach(() => {
  for (const name of VARIABLES) vi.stubEnv(name, "");
  for (const name of VARIABLES.filter((n) => n.endsWith("_BASE_URL"))) vi.stubEnv(name, undefined);
  vi.stubEnv("RATE_LIMIT_PER_MINUTE", "10000");
  vi.stubGlobal("fetch", () => {
    throw new Error("Unexpected network call in a test");
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
