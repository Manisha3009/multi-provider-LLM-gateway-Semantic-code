import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { setTestDatabase, toDatabaseError, type Database, type Queryable } from "@/lib/database/client";

type Runner = Pick<PGlite, "query">;

const wrap = (runner: Runner): Queryable => ({
  async query<T>(sql: string, params: unknown[] = []) {
    try {
      const result = await runner.query<T>(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows || result.rows.length };
    } catch (error) {
      throw toDatabaseError(error);
    }
  },
});

/** PostgreSQL compiled to WebAssembly with the real pgvector extension, running the project's own schema. */
export async function startDatabase({ migrate = true } = {}) {
  const pg = await PGlite.create({ extensions: { vector } });
  if (migrate) await pg.exec(readFileSync("database/schema.sql", "utf8"));
  const db: Database = {
    ...wrap(pg),
    transaction: (work) => pg.transaction((tx) => work(wrap(tx as unknown as Runner))) as Promise<Awaited<ReturnType<typeof work>>>,
  };
  setTestDatabase(db);
  return {
    db,
    reset: () => pg.exec("TRUNCATE cache_entries, llm_requests, provider_usage, application_settings CASCADE"),
    async stop() {
      setTestDatabase(null);
      await pg.close();
    },
  };
}
