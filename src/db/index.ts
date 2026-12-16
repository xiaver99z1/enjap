import { neon, Pool } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import {
  drizzle as drizzlePool,
  type NeonDatabase,
} from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

let cachedDb: NeonHttpDatabase<typeof schema> | null = null;
let cachedPool: Pool | null = null;
let cachedTxDb: NeonDatabase<typeof schema> | null = null;

function requireDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is not configured. Set the pooled Neon PostgreSQL connection string in .env.",
    );
  }
  return databaseUrl;
}

/**
 * Returns the Drizzle ORM instance bound to Neon's pooled runtime URL (`DATABASE_URL`).
 */
export function getDb(): NeonHttpDatabase<typeof schema> {
  if (cachedDb) {
    return cachedDb;
  }

  const sql = neon(requireDatabaseUrl());
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

export type DbTransaction = Parameters<
  Parameters<NeonDatabase<typeof schema>["transaction"]>[0]
>[0];

/**
 * Runs a callback inside an interactive PostgreSQL transaction with row-locking support.
 */
export async function withDbTransaction<T>(
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!cachedTxDb) {
    cachedPool = new Pool({ connectionString: requireDatabaseUrl() });
    cachedTxDb = drizzlePool(cachedPool, { schema });
  }
  return cachedTxDb.transaction(fn);
}

export * from "./schema";
