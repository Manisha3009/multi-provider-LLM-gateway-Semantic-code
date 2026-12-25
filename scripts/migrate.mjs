// Applies database/migrations/*.sql in order, once each. Usage: npm run db:migrate
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const file of [".env.local", ".env"]) {
  const path = join(root, file);
  if (existsSync(path)) process.loadEnvFile(path);
}

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is empty. Copy .env.example to .env.local and paste your Neon connection string.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const applied = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const dir = join(root, "database", "migrations");
  const pending = readdirSync(dir).filter((f) => f.endsWith(".sql") && !applied.has(f)).sort();
  for (const name of pending) {
    await client.query("BEGIN");
    try {
      await client.query(readFileSync(join(dir, name), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`${name} failed and was rolled back: ${error.message}`);
    }
    console.log(`Applied ${name}`);
  }
  const { rows } = await client.query("SELECT extversion FROM pg_extension WHERE extname = 'vector'");
  console.log(pending.length ? "Database is ready." : "Database was already up to date.");
  console.log(`pgvector version: ${rows[0]?.extversion ?? "not installed"}`);
} catch (error) {
  console.error(`Migration failed: ${error.message || error.code || error}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
