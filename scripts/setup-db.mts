/** Applies supabase/schema.sql, functions.sql and views.sql, in that order. Safe to re-run. */
import { readFileSync } from "node:fs";
import { connect } from "./db.mts";

const sql = connect();
for (const f of ["schema.sql", "functions.sql", "views.sql"]) {
  await sql.unsafe(readFileSync(`supabase/${f}`, "utf8"));
  console.log(`applied supabase/${f}`);
}
await sql.end();
