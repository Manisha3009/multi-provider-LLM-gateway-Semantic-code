-- Multi-Provider LLM Gateway: PostgreSQL schema.
-- Applied by `npm run db:migrate`; you can also paste it into the Neon SQL editor.
-- Every statement is safe to run again.

CREATE EXTENSION IF NOT EXISTS vector;

-- One stored answer per (provider, model, system instruction, normalized prompt).
CREATE TABLE IF NOT EXISTS cache_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_prompt   text        NOT NULL,
  normalized_prompt text        NOT NULL,
  prompt_hash       text        NOT NULL,               -- sha-256 of normalized_prompt
  scope_hash        text        NOT NULL DEFAULT '',    -- sha-256 of the system instruction, '' if none
  embedding         vector(1536),                       -- NULL when no embedding could be made
  embedding_model   text,                               -- vectors of different models are never compared
  response          text        NOT NULL,
  provider          text        NOT NULL,
  model             text        NOT NULL,
  similarity_score  double precision,                   -- similarity of the most recent hit
  input_tokens      integer     NOT NULL DEFAULT 0,     -- usage and cost of the original call,
  output_tokens     integer     NOT NULL DEFAULT 0,     -- the basis of the savings estimates
  usage_estimated   boolean     NOT NULL DEFAULT false,
  latency_ms        integer     NOT NULL DEFAULT 0,     -- measured provider latency of the original call
  created_at        timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz,                        -- NULL = never expires
  hit_count         integer     NOT NULL DEFAULT 0,
  last_hit_at       timestamptz,
  CONSTRAINT cache_entries_embedding_has_model CHECK ((embedding IS NULL) = (embedding_model IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS cache_entries_unique_prompt
  ON cache_entries (provider, model, scope_hash, prompt_hash);
CREATE INDEX IF NOT EXISTS cache_entries_prompt_hash ON cache_entries (prompt_hash, scope_hash);
CREATE INDEX IF NOT EXISTS cache_entries_expires_at ON cache_entries (expires_at);
CREATE INDEX IF NOT EXISTS cache_entries_created_at ON cache_entries (created_at DESC);
CREATE INDEX IF NOT EXISTS cache_entries_embedding_hnsw
  ON cache_entries USING hnsw (embedding vector_cosine_ops);

-- One row per request to the gateway, whether the cache or a provider answered.
CREATE TABLE IF NOT EXISTS llm_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           text        NOT NULL,              -- who answered, or was asked if it failed
  model              text        NOT NULL,
  requested_provider text        NOT NULL,              -- differs from provider after a fallback
  requested_model    text        NOT NULL,
  prompt             text        NOT NULL,
  response_status    text        NOT NULL CHECK (response_status IN ('success', 'error')),
  error_code         text,
  latency_ms         integer     NOT NULL,              -- whole gateway request
  input_tokens       integer,
  output_tokens      integer,
  usage_estimated    boolean     NOT NULL DEFAULT false,
  cache_status       text        NOT NULL CHECK (cache_status IN ('exact_hit', 'semantic_hit', 'miss', 'bypass')),
  similarity_score   double precision,
  cache_entry_id     uuid REFERENCES cache_entries (id) ON DELETE SET NULL,
  estimated_cost     numeric(14, 8),                    -- NULL when the model has no configured price
  cost_avoided       numeric(14, 8),                    -- hits only
  time_saved_ms      integer,                           -- hits only: original latency minus this one
  client_hash        text,                              -- keyed hash of the caller, for rate limiting
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS llm_requests_created_at ON llm_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS llm_requests_client ON llm_requests (client_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS llm_requests_cache_entry ON llm_requests (cache_entry_id);

-- One row per call that really went out to a provider, including embedding
-- calls and calls that failed before a fallback took over.
CREATE TABLE IF NOT EXISTS provider_usage (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider        text        NOT NULL,
  model           text        NOT NULL,
  kind            text        NOT NULL CHECK (kind IN ('chat', 'embedding')),
  success         boolean     NOT NULL,
  error_code      text,
  attempts        integer     NOT NULL DEFAULT 1,       -- 1 + retries
  latency_ms      integer     NOT NULL,
  input_tokens    integer,
  output_tokens   integer,
  usage_estimated boolean     NOT NULL DEFAULT false,
  estimated_cost  numeric(14, 8),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS provider_usage_created_at ON provider_usage (created_at DESC);
CREATE INDEX IF NOT EXISTS provider_usage_provider ON provider_usage (provider, model, created_at DESC);

-- Non-secret settings only. API keys live in environment variables.
CREATE TABLE IF NOT EXISTS application_settings (
  key        text PRIMARY KEY,
  value      jsonb       NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
