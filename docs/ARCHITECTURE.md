# Architecture

```mermaid
flowchart TD
    A[User prompt] --> B[Next.js API: POST /api/chat]
    B --> C[Access check, rate limit, Zod validation]
    C --> D[Normalize and look for the identical prompt]
    D -- found --> H[Return cached answer]
    D -- not found --> E[Create embedding]
    E --> F[pgvector cosine search]
    F --> G{Similarity at or above threshold?}
    G -- yes --> H
    G -- no --> I[Provider router]
    I --> J[OpenAI / Claude / Gemini / Groq]
    J --> K[Normalize response]
    K --> L[(Save answer and embedding)]
    L --> M[Return new answer]
    H --> N[(Log request)]
    M --> N
```

## Each stage, with an example

Suppose "What is semantic caching?" is already stored for `gpt-6.2-sol`, and someone sends "Explain semantic caching to me".
The scores below are made up for illustration.

| Stage | What happens | In the example | Code |
| --- | --- | --- | --- |
| API gateway | Checks access and the per-client rate limit | Allowed | `app/api/chat/route.ts` |
| Validation | Zod checks types, lengths and names. Unknown fields are refused, so typos surface | Valid | `lib/validation/schemas.ts` |
| Normalization | Evens out case, spacing and closing punctuation. Prompts with code blocks are left alone | `explain semantic caching to me` | `lib/cache/normalize.ts` |
| Exact lookup | Compares a SHA-256 hash, which needs no embedding call | No identical prompt | `lib/cache/repository.ts` |
| Embedding | Turns meaning into 1,536 numbers and checks the size | `[0.012, -0.044, ...]` | `lib/embeddings/index.ts` |
| Semantic search | pgvector returns the 5 nearest stored prompts | "What is semantic caching?" at 0.93 | `lib/cache/repository.ts` |
| Threshold check | Takes the best match at or above the threshold | 0.93 >= 0.90, a semantic hit | `lib/cache/similarity.ts` |
| Provider router | On a miss, calls the chosen provider with a timeout and retries | Skipped | `lib/routing/router.ts` |
| Response normalization | Turns four response formats into one | Skipped | `lib/providers/*.ts` |
| Save | Stores answer, embedding, tokens, latency and expiry | Skipped | `lib/cache/repository.ts` |
| Return and log | Records the outcome for the dashboards | `semantic_hit` | `lib/routing/gateway.ts` |

## Decisions worth knowing

**What an answer may be reused for.** The same provider, model and system instruction. Settings can widen this to any model; the response then
names the model that wrote it.

**Follow-up questions skip the cache.** "Explain more" means something different in every conversation. A request with earlier turns is
marked `bypass`.

**Numbers must match.** "Convert 5 km" and "Convert 7 km" have nearly identical embeddings but different answers. If the numbers differ, a
match is refused at any score.

**Embedding models are never mixed.** Vectors of different models are not comparable, so each row stores its model name and searches filter on it.

**Bad answers are not stored.** Refusals, failures and answers cut off at the output limit are never cached.

**A broken cache never breaks chat.** If the database or the embedding call fails, the provider still answers and the response carries a warning.

**Fallback is opt-in and visible.** It is off by default, only reacts to provider problems (outage, quota, bad key, timeout, missing model), and
the response says who failed and who answered. A refusal is never sent to another provider.

**Timeouts are layered.** Each attempt has a limit, the whole request has a 110 second budget, and Vercel stops the function at 120 seconds.

## Data

| Table | Holds |
| --- | --- |
| `cache_entries` | Answers, embeddings, expiry, hit counts, and the original tokens and latency |
| `llm_requests` | One row per gateway request, cached or not |
| `provider_usage` | One row per call that reached a provider, including embeddings and failures before a fallback |
| `application_settings` | Saved settings. Never keys |

`cache_entries.similarity_score` is the similarity of the most recent hit. A unique index on provider, model, system instruction and prompt
hash means simultaneous identical prompts end up as one row.

## How the numbers are worked out

- **Cost** is tokens times the price in Settings. If a provider reports no tokens, they are estimated at four characters each and labelled.
- **Cost avoided** prices the original call's tokens again for each hit. Embedding spend is shown next to it.
- **Time saved** is the measured provider time of the original call minus the measured time of the cached request.
- **Hit rate** is hits divided by hits plus misses. Skipped requests are not counted.
- A model without a price shows no cost.

## Security

Keys are read only in server modules marked `server-only`, which fail the build if imported by browser code. In production every route except
`/api/health` and `/api/auth` needs `ADMIN_TOKEN` as a bearer token or a signed, HTTP-only session cookie. `PUBLIC_DEMO=true` opens reading
and chatting, never deleting or settings. Caller addresses are stored only as keyed hashes. Prompts are stored in your database as plain text.
