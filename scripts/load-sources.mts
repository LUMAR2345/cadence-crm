/**
 * Loads the three CSV files into the raw source tables, exactly as they are (all text, no cleaning).
 * row_no = line number of the data row in the file. Re-running inserts nothing new (on conflict do nothing),
 * and appending lines to a CSV loads only the new lines.
 * Also loads the synthetic answer key into eval_ground_truth (used only to MEASURE the identity rule).
 */
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { connect } from "./db.mts";

const sql = connect();

const SOURCES = [
  { file: "data/webshop_orders.csv", table: "src_webshop_order" },
  { file: "data/workshop_tickets.csv", table: "src_workshop_ticket" },
  { file: "data/ride_signups.csv", table: "src_ride_signup" },
] as const;

for (const s of SOURCES) {
  const records: Record<string, string>[] = parse(readFileSync(s.file, "utf8"), { columns: true, skip_empty_lines: true, trim: false });
  const rows = records.map((r, i) => ({ row_no: i + 1, ...r }));
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const res = await sql`insert into ${sql(s.table)} ${sql(chunk)} on conflict (row_no) do nothing returning row_no`;
    inserted += res.length;
  }
  console.log(`${s.table}: ${rows.length} rows in file, ${inserted} newly loaded`);
}

const truth: { source: string; row_no: string; person_key: string }[] = parse(readFileSync("data/answer_key/ground_truth.csv", "utf8"), { columns: true });
const t = truth.map((r) => ({ source_name: r.source, source_row_no: Number(r.row_no), person_key: r.person_key }));
for (let i = 0; i < t.length; i += 1000) {
  await sql`insert into eval_ground_truth ${sql(t.slice(i, i + 1000))} on conflict do nothing`;
}
console.log(`eval_ground_truth: ${t.length} rows (synthetic answer key)`);
await sql.end();
