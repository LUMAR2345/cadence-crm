"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { countSegment, describe, parseCriteria, where } from "@/lib/segments";

/** Live count while the rule is being edited. Nothing is saved. */
export async function previewSegment(input: unknown) {
  const c = parseCriteria(input);
  const counts = await countSegment(sql, c);
  const sample = await sql`
    select contact_id::int as contact_id, display_name, lifecycle_stage, in_holdout
    from audience_member where ${where(sql, c)} ${c.exclude_holdout ? sql`and not in_holdout` : sql``}
    order by contact_id limit 8`;
  return { ...counts, description: describe(c), sample: sample.map((s) => ({ ...s })) as { contact_id: number; display_name: string | null; lifecycle_stage: string; in_holdout: boolean }[] };
}

/** Saving stores the DEFINITION (criteria JSON). The rows are never stored. */
export async function saveSegment(form: { id?: number | null; name: string; description?: string; activation?: string; criteria: unknown }) {
  const name = String(form.name ?? "").trim().slice(0, 120);
  if (!name) return { error: "Give the segment a name." };
  const c = parseCriteria(form.criteria);
  const description = String(form.description ?? "").slice(0, 1000);
  const activation = String(form.activation ?? "").slice(0, 1000);
  let id = form.id ?? null;
  if (id) {
    await sql`update segment set name = ${name}, description = ${description}, activation = ${activation},
              criteria = ${sql.json(c as never)}, updated_at = now() where segment_id = ${id}`;
  } else {
    const [r] = await sql`insert into segment (name, description, activation, criteria)
                          values (${name}, ${description}, ${activation}, ${sql.json(c as never)}) returning segment_id::int as id`;
    id = r.id as number;
  }
  revalidatePath("/segments");
  return { id };
}
