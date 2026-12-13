import { sql } from "@/lib/db";
import { parseCriteria, where } from "@/lib/segments";

/**
 * CSV of a SAVED segment, re-run at the moment of export.
 * Only the fields a campaign needs: who (CRM id), how to greet them (first name), where to send (channel + address).
 * Deliberately NOT exported: surname, postcode, spend, history, consent dates, other identifiers.
 * The campaign tool doesn't need them, and every extra column is extra exposure if the file leaks.
 */
export async function GET(_req: Request, ctx: RouteContext<"/segments/[id]/export">) {
  const id = Number((await ctx.params).id);
  const [s] = await sql`select name, criteria from segment where segment_id = ${id}`;
  if (!s) return new Response("Segment not found", { status: 404 });
  const c = parseCriteria(s.criteria);
  const rows = await sql`
    select contact_id::int as contact_id, split_part(coalesce(display_name, ''), ' ', 1) as first_name, channel, address
    from audience_member
    where ${where(sql, c)} ${c.exclude_holdout ? sql`and not in_holdout` : sql``}
    order by contact_id`;
  const esc = (v: unknown) => {
    const t = String(v ?? "");
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const csv = ["contact_id,first_name,channel,address", ...rows.map((r) => [r.contact_id, r.first_name, r.channel, r.address].map(esc).join(","))].join("\n") + "\n";
  const file = `${String(s.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${file}"`,
      "cache-control": "no-store",
      "x-row-count": String(rows.length),
    },
  });
}
