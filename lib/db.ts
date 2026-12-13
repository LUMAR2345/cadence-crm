import "server-only";
import postgres from "postgres";
import { connection } from "next/server";

/**
 * One Postgres client for the whole app, used ONLY in server code.
 * DATABASE_URL never reaches the browser (it has no NEXT_PUBLIC_ prefix).
 * prepare:false is required by Supabase's transaction pooler.
 */
const g = globalThis as unknown as { __sql?: postgres.Sql };
export const sql: postgres.Sql =
  g.__sql ?? postgres(process.env.DATABASE_URL ?? "", { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
if (process.env.NODE_ENV !== "production") g.__sql = sql;

/** Call at the top of every page that reads the database: the data is live, never prerendered. */
export async function live() {
  await connection();
  return sql;
}
