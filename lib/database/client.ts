import "server-only";
import { Pool, type PoolClient } from "pg";
import { env } from "@/lib/env";
import { GatewayError } from "@/lib/errors";

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface Queryable {
  query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface Database extends Queryable {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}

const CONNECTION_CODES = new Set(["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "28P01", "28000", "3D000", "53300"]);
const SCHEMA_CODES = new Set(["42P01", "42703", "42704", "42883"]);

/** Hides driver messages, which can contain host names and SQL, from API callers. */
export function toDatabaseError(error: unknown): GatewayError {
  if (error instanceof GatewayError) return error;
  const e = error as { code?: string; message?: string };
  if (e.code && SCHEMA_CODES.has(e.code)) {
    return new GatewayError(
      "database_schema_missing",
      "The database is reachable but its tables are missing or out of date. Run: npm run db:migrate",
      { status: 503 },
    );
  }
  if ((e.code && CONNECTION_CODES.has(e.code)) || /timeout|terminated|connect/i.test(e.message ?? "")) {
    return new GatewayError("database_unreachable", "Could not connect to PostgreSQL. Check DATABASE_URL.", {
      status: 503,
      retryable: true,
    });
  }
  console.error("[database]", e.code ?? "", e.message ?? error);
  return new GatewayError("database_error", "The database could not complete the operation.", { status: 500 });
}

function wrap(client: Pool | PoolClient): Queryable {
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      try {
        const result = await client.query(sql, params);
        return { rows: result.rows as T[], rowCount: result.rowCount ?? 0 };
      } catch (error) {
        throw toDatabaseError(error);
      }
    },
  };
}

function createDatabase(url: string): Database {
  const pool = new Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    query_timeout: 15_000,
    allowExitOnIdle: true,
  });
  // A dropped idle connection must not crash the server.
  pool.on("error", (error) => console.error("[database] idle connection:", error.message));
  return {
    ...wrap(pool),
    async transaction(work) {
      const client = await pool.connect().catch((error) => {
        throw toDatabaseError(error);
      });
      try {
        await client.query("BEGIN");
        const result = await work(wrap(client));
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw toDatabaseError(error);
      } finally {
        client.release();
      }
    },
  };
}

// Kept on globalThis so hot reloads in development reuse one pool.
const store = globalThis as unknown as { __gatewayDb?: { url: string; db: Database } };
let testDatabase: Database | null = null;

/** Lets the test suite run the real SQL against an embedded PostgreSQL. */
export function setTestDatabase(db: Database | null) {
  testDatabase = db;
}

/** The database, or null when DATABASE_URL is not set. */
export function getDatabase(): Database | null {
  if (testDatabase) return testDatabase;
  const url = env("DATABASE_URL");
  if (!url) return null;
  if (store.__gatewayDb?.url !== url) store.__gatewayDb = { url, db: createDatabase(url) };
  return store.__gatewayDb.db;
}

export function requireDatabase(): Database {
  const db = getDatabase();
  if (!db) {
    throw new GatewayError(
      "database_not_configured",
      "No database is configured. Set DATABASE_URL, then run: npm run db:migrate",
      { status: 503 },
    );
  }
  return db;
}
