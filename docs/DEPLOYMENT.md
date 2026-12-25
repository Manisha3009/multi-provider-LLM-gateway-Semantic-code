# Run, publish and deploy

Commands are for PowerShell in the VS Code or Antigravity terminal. Run them inside the `multi-provider-llm-gateway` folder.

## 1. Run it locally

You need [Node.js](https://nodejs.org) 22.12 or newer. Check with `node -v`.

```powershell
npm install
Copy-Item .env.example .env.local
```

Open `.env.local` and add at least one provider key. Then:

```powershell
npm run dev
```

Open http://localhost:3000. The dashboard lists anything that is still missing.

## 2. Create the Neon database

1. Sign up at [neon.com](https://neon.com) and create a project. Any recent PostgreSQL version works. Pick the region closest to you.
2. On the project dashboard choose **Connect**, keep **Connection pooling** on, and copy the connection string. The host contains `-pooler`.
3. Paste it into `.env.local`:

   ```
   DATABASE_URL=postgresql://USER:PASSWORD@ep-example-pooler.REGION.aws.neon.tech/neondb?sslmode=require
   ```

## 3. Enable pgvector and create the tables

```powershell
npm run db:migrate
```

This runs `CREATE EXTENSION IF NOT EXISTS vector`, creates the four tables and their indexes, and prints the pgvector version.
It is safe to run again. You can also paste `database/schema.sql` into the Neon SQL editor.

Restart `npm run dev`. The sidebar should say **Semantic cache ready**.

## 4. Get provider keys

| Provider | Variable | Where | Used for |
| --- | --- | --- | --- |
| OpenAI | `OPENAI_API_KEY` | https://platform.openai.com/api-keys | Chat and embeddings |
| Claude | `ANTHROPIC_API_KEY` | https://platform.claude.com/settings/keys | Chat |
| Gemini | `GOOGLE_GENERATIVE_AI_API_KEY` | https://aistudio.google.com/apikey | Chat and embeddings |
| Groq | `GROQ_API_KEY` | https://console.groq.com/keys | Chat |

One key is enough to chat. **Semantic matching needs an OpenAI or a Gemini key**, because it depends on embeddings. With only Claude or
Groq, identical prompts are still cached.

Set a spending limit in each provider's console before you deploy.

Check your keys with real calls, which cost a fraction of a cent:

```powershell
npm run test:live
```

## 5. Check the code

```powershell
npm run lint
npm test
npm run build
```

`npm run build` followed by `npm start` runs the production version locally. Production mode needs `ADMIN_TOKEN` in `.env.local`.

## 6. Push to GitHub

1. On GitHub create an empty repository named `multi-provider-llm-gateway`, without a README.
2. Then run:

   ```powershell
   git init
   git add .
   git status
   ```

   Check that `.env.local` is **not** in the list. It is git-ignored.

   ```powershell
   git commit -m "Multi-provider LLM gateway with semantic cache"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/multi-provider-llm-gateway.git
   git push -u origin main
   ```

## 7. Import it into Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. Choose **Add New > Project** and import `multi-provider-llm-gateway`.
3. Keep the detected Next.js settings. The root directory is the repository root.
4. Do not deploy yet. Add the environment variables first.

## 8. Set the environment variables

Create an admin token:

```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Add these under **Environment Variables**:

| Variable | Value |
| --- | --- |
| `ADMIN_TOKEN` | The token you just created. **Required:** a deployment without it stays closed. |
| `DATABASE_URL` | The same Neon string as in `.env.local` |
| One or more provider keys | As in step 4 |
| `PUBLIC_DEMO` | Optional. `true` lets visitors chat and read dashboards without signing in. They spend your credits and can read stored prompts. |
| Others from `.env.example` | Optional |

Never add a secret under a name that starts with `NEXT_PUBLIC_`.

## 9. Deploy

Choose **Deploy**. Then open the site, sign in with the admin token, and look at the dashboard. `https://YOUR-SITE.vercel.app/api/health` should
report `"state": "ready"`.

The tables already exist if you ran step 3 against the same database. If you use a separate production database, put its string into
`.env.local` for a moment, run `npm run db:migrate`, and change it back.

A chat request may take up to 120 seconds (`maxDuration` in `app/api/chat/route.ts`). If your Vercel plan allows less, lower that number, and
also `REQUEST_BUDGET_MS` in `lib/routing/gateway.ts` so it stays about 10 seconds shorter.

## 10. Redeploy after changes

```powershell
git add .
git commit -m "Describe the change"
git push
```

Vercel builds every push to `main`. Changed environment variables only apply after a new deployment: **Deployments > ... > Redeploy**.
