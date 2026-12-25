# Multi-Provider LLM Gateway & Semantic Cache

One API for OpenAI, Claude, Gemini and Groq, with a semantic cache in front of it. When someone asks a question that means the same as an
earlier one, the gateway answers from PostgreSQL instead of paying for another LLM call.

![AI Playground showing a semantic cache hit](public/images/playground.png)

## Features

- **Unified gateway.** One request format for four providers, with timeouts, retries, rate-limit handling and clear errors.
- **Real semantic cache.** Embeddings, pgvector and cosine similarity with an adjustable threshold. Exact and semantic hits are told apart, and the score is shown.
- **Optional fallback.** Off by default. When it switches provider, it says so.
- **Playground.** Hit or miss badge, matched prompt, similarity, tokens, cost, time saved, and a step-by-step trace of each answer.
- **Cache management.** Search, inspect and delete entries, remove expired ones, or test a prompt against the cache.
- **Analytics.** Hit rate, latency, provider usage, tokens, estimated cost and estimated savings, all from logged requests.
- **Settings.** Threshold, expiry, defaults, fallback, models and prices.
- **Access protection.** A deployed gateway stays closed until you set an admin token.

## Architecture

```mermaid
flowchart LR
    A[Prompt] --> B[Validate] --> C{Identical prompt?}
    C -- yes --> H[Cached answer]
    C -- no --> D[Embedding] --> E[pgvector search] --> F{Similar enough?}
    F -- yes --> H
    F -- no --> G[OpenAI / Claude / Gemini / Groq] --> S[(Save)] --> R[New answer]
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains every stage with an example.

## Technology

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui components, Recharts, Zod, PostgreSQL with pgvector, the official
provider SDKs, and Vitest. Built for Vercel and Neon.

## Quick start

You need Node.js 22.12 or newer. In PowerShell:

```powershell
npm install
Copy-Item .env.example .env.local
# Edit .env.local: add a provider key and DATABASE_URL
npm run db:migrate
npm run dev
```

Open http://localhost:3000. Without a database you can chat, but nothing is cached or logged, and the app says so.

[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) covers Neon, provider keys, GitHub and Vercel step by step.

| Command | Does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run lint` | ESLint |
| `npm test` | Tests, with mocked providers and an embedded PostgreSQL with pgvector |
| `npm run test:live` | Small real calls to every provider you have a key for |
| `npm run build` | Production build |
| `npm run db:migrate` | Creates or updates the tables |

## Environment variables

[.env.example](.env.example) documents all of them. The main ones:

| Variable | Needed | Meaning |
| --- | --- | --- |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY` | At least one | Provider keys |
| `DATABASE_URL` | For caching and analytics | PostgreSQL with pgvector |
| `ADMIN_TOKEN` | When deployed | 16 characters or more |
| `PUBLIC_DEMO` | No | Lets visitors chat and read without signing in |
| `EMBEDDING_PROVIDER` | No | `auto`, `openai` or `google` |
| `SIMILARITY_THRESHOLD`, `CACHE_TTL_SECONDS`, `DEFAULT_PROVIDER`, `DEFAULT_MODEL` | No | Starting values for Settings |

Semantic matching needs an OpenAI or a Gemini key for embeddings. With only Claude or Groq, identical prompts still match.

## API

```powershell
$headers = @{ Authorization = "Bearer $env:ADMIN_TOKEN" }
Invoke-RestMethod -Method POST -Uri "http://localhost:3000/api/chat" -Headers $headers `
  -ContentType "application/json" -Body '{"prompt":"What is semantic caching?","provider":"openai"}'
```

| Endpoint | Does |
| --- | --- |
| `POST /api/chat` | Answers a prompt |
| `POST /api/cache/search` | Ranks stored prompts by similarity |
| `GET /api/cache/stats` | Cache totals and time series |
| `GET /api/cache/entries` | Lists entries |
| `DELETE /api/cache/entries/[id]` | Deletes one entry (admin) |
| `DELETE /api/cache/clear` | Deletes all entries (admin) |
| `POST /api/cache/cleanup` | Deletes expired entries (admin) |
| `GET /api/providers`, `POST /api/providers/test` | Provider status, key check (admin) |
| `GET /api/analytics` | Provider statistics and recent requests |
| `GET /api/settings`, `PATCH /api/settings` | Reads, changes settings (admin to change) |
| `GET /api/health` | Setup status |

The **API Documentation** page in the app has fields, responses, errors and copyable examples.

## Screenshots

Taken with a local test server standing in for the providers, so the answers and figures are sample data.

| Dashboard | Cache analytics |
| --- | --- |
| ![Dashboard](public/images/dashboard.png) | ![Cache analytics](public/images/cache-analytics.png) |

## Choosing a threshold

The default is 0.90. It is careful: it avoids wrong matches, but looser rewordings can score lower and miss. Typical scores depend on the
embedding model. Ask a few of your own questions in two ways on the **Semantic Cache** page, look at the scores, and only then lower it.

## Prices

Built-in prices are list prices checked in December 2026. All costs are estimates and your provider's invoice is what counts. When a
price or model changes, update it under **Settings > Models and pricing**; no code change is needed.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| "Connect a database to use this page" | Set `DATABASE_URL` in `.env.local` and restart |
| "The database has no tables yet" | `npm run db:migrate` |
| "The database is not reachable" | Copy the whole string from Neon again, password included |
| Reworded prompts always miss | Check that an embedding provider is configured, then compare scores with the threshold |
| "Only identical prompts can match" | Add an OpenAI or a Gemini key |
| "rejected the API key" | Check the key and that billing is active, then use **Test connection** |
| "does not offer this model" | Your account may lack access. Pick another model or add one in Settings |
| "Finish securing this deployment" | Set `ADMIN_TOKEN` and redeploy |
| A changed variable has no effect | Restart `npm run dev`, or redeploy on Vercel |
| `npm.ps1 cannot be loaded` in PowerShell | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use Command Prompt |

## Project layout

```
app/          Pages and API routes
components/   Interface, grouped by page; ui/ holds the shadcn/ui components
hooks/        Browser data loading and conversation state
lib/          providers, embeddings, cache, routing, analytics, database, validation, utils
database/     schema.sql and migrations
docs/         Architecture and deployment guides
scripts/      Migration script
tests/        Automated tests; tests/live makes real calls
types/        Types shared by server and browser
```
