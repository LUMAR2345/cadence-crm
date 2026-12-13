import Link from "next/link";
import { live } from "@/lib/db";
import { normaliseName } from "@/lib/identity/normalise";
import { Badge, Consent, LIFECYCLE_TONE, PageTitle, day, eur, int } from "@/lib/ui";

const PAGE = 25;

export default async function Contacts({ searchParams }: PageProps<"/contacts">) {
  const sql = await live();
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const stage = ["prospect", "customer", "repeat", "lapsed"].includes(String(sp.stage)) ? String(sp.stage) : "";
  const page = Math.max(1, Number(sp.page) || 1);

  const digits = q.replace(/\D/g, "");
  const nameQ = normaliseName(q);
  const conds = [sql`true`];
  if (q) {
    conds.push(sql`(
      ${/^\d+$/.test(q) ? sql`contact_id = ${Number(q)} or` : sql``}
      email_norm ilike ${"%" + q.toLowerCase() + "%"}
      ${nameQ ? sql`or lower(unaccent_name) like ${"%" + nameQ + "%"}` : sql``}
      ${digits.length >= 4 ? sql`or phone_norm like ${"%" + digits + "%"}` : sql``}
    )`);
  }
  if (stage) conds.push(sql`lifecycle_stage = ${stage}`);
  const where = conds.reduce((a, b) => sql`${a} and ${b}`);

  const base = sql`
    select p.*, c.name_norm as unaccent_name from contact_profile p join contact c using (contact_id)`;
  const [{ n }] = await sql`select count(*)::int as n from (${base}) x where ${where}`;
  const rows = await sql`
    select * from (${base}) x where ${where}
    order by last_seen_at desc nulls last, contact_id
    limit ${PAGE} offset ${(page - 1) * PAGE}`;
  const pages = Math.max(1, Math.ceil(n / PAGE));
  const link = (p: number) => `/contacts?${new URLSearchParams({ ...(q && { q }), ...(stage && { stage }), page: String(p) })}`;

  return (
    <div>
      <PageTitle title="Contacts">
        One row per person, prospects and customers in the same table. Merged ids are hidden here (they still resolve if you open
        them directly).
      </PageTitle>

      <form className="mb-4 flex flex-wrap gap-2 text-sm" action="/contacts">
        <input name="q" defaultValue={q} placeholder="Search name, email, phone or CRM id" className="w-72 rounded border border-stone-300 bg-white px-3 py-1.5" />
        <select name="stage" defaultValue={stage} className="rounded border border-stone-300 bg-white px-2 py-1.5">
          <option value="">All lifecycle stages</option>
          <option value="prospect">Prospect</option>
          <option value="customer">Customer</option>
          <option value="repeat">Repeat</option>
          <option value="lapsed">Lapsed</option>
        </select>
        <button className="rounded bg-stone-900 px-3 py-1.5 text-white">Search</button>
        {(q || stage) && <Link href="/contacts" className="px-2 py-1.5 underline text-stone-600">clear</Link>}
        <span className="ml-auto self-center text-stone-500">{int(n)} people</span>
      </form>

      <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
        <table className="data">
          <thead>
            <tr>
              <th>CRM id</th><th>Name</th><th>Email</th><th>Phone</th><th>Stage</th><th>Consent</th><th>Sources</th>
              <th className="num">Spend</th><th>Last seen</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.contact_id} className="hover:bg-stone-50">
                <td><Link className="underline tabular-nums" href={`/contacts/${r.contact_id}`}>#{r.contact_id}</Link></td>
                <td><Link href={`/contacts/${r.contact_id}`}>{r.display_name ?? <span className="text-stone-400">(no name)</span>}</Link></td>
                <td className="text-stone-600">{r.email_norm ?? <span className="text-stone-400">—</span>}</td>
                <td className="text-stone-600 tabular-nums">{r.phone_norm ?? <span className="text-stone-400">—</span>}</td>
                <td><Badge tone={LIFECYCLE_TONE[r.lifecycle_stage]}>{r.lifecycle_stage}</Badge></td>
                <td className="space-x-1 whitespace-nowrap">
                  <Consent channel="email" granted={r.email_consent} reachable={!!r.email_norm} />
                  <Consent channel="sms" granted={r.sms_consent} reachable={/^\+34[67]/.test(r.phone_norm ?? "")} />
                </td>
                <td className="text-xs text-stone-600">{[r.in_webshop && "web", r.in_workshop && "workshop", r.in_rides && "rides"].filter(Boolean).join(" · ")}</td>
                <td className="num">{eur(r.total_spend_eur)}</td>
                <td className="whitespace-nowrap">{day(r.last_seen_at)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} className="text-center text-stone-500 py-6">Nobody matches.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center gap-3 text-sm">
        {page > 1 && <Link className="underline" href={link(page - 1)}>← previous</Link>}
        <span className="text-stone-500">page {page} of {pages}</span>
        {page < pages && <Link className="underline" href={link(page + 1)}>next →</Link>}
      </div>
    </div>
  );
}
