import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { live } from "@/lib/db";
import { Badge, Card, Consent, LIFECYCLE_TONE, WEEKDAYS, day, eur, int } from "@/lib/ui";

const PASS_LABEL: Record<number, string> = { 0: "0 · duplicate line", 1: "1 · email", 2: "2 · phone", 3: "3 · phone, other email", 4: "4 · review", 5: "5 · unmatched" };
const SOURCE_TONE = { webshop: "blue", workshop: "amber", rides: "green" } as const;

export default async function ContactDetail({ params, searchParams }: PageProps<"/contacts/[id]">) {
  const sql = await live();
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [c] = await sql`select contact_id, merged_into, created_at from contact where contact_id = ${id}`;
  if (!c) notFound();
  if (c.merged_into != null) {
    // A dead id never breaks: it resolves to the survivor.
    const [{ r }] = await sql`select resolve_contact_id(${id}) as r`;
    redirect(`/contacts/${r}?from=${id}`);
  }

  const [p] = await sql`select * from contact_profile where contact_id = ${id}`;
  const timeline = await sql`
    select occurred_at, type, amount_eur, channel, source_name, source_record_id, product, category
    from interaction where contact_id = ${id} order by occurred_at desc, interaction_id desc`;
  const links = await sql`
    select l.link_id, l.source_name, l.source_row_no, l.source_record_id, l.pass, l.match_method, l.match_score, l.email_norm, l.phone_norm, l.resolved_at,
           coalesce(w.customer_name, t.customer_name, r.full_name) as raw_name,
           coalesce(w.customer_email, r.email)                     as raw_email,
           coalesce(w.phone, t.phone, r.mobile)                    as raw_phone,
           coalesce(w.ordered_at, t.checked_in, r.ride_date)       as raw_date,
           coalesce(w.postcode, t.postcode)                        as raw_postcode
    from contact_source_link l
    left join src_webshop_order   w on l.source_name = 'webshop'  and w.row_no = l.source_row_no
    left join src_workshop_ticket t on l.source_name = 'workshop' and t.row_no = l.source_row_no
    left join src_ride_signup     r on l.source_name = 'rides'    and r.row_no = l.source_row_no
    where l.contact_id = ${id}
    order by l.pass, l.link_id`;
  const consents = await sql`select channel, granted, captured_at, source_name, wording from consent_event where contact_id = ${id} order by captured_at desc`;
  const merges = await sql`select * from merge_log where survivor_id = ${id} or merged_id = ${id} order by merged_at desc`;
  const reviews = await sql`select * from identity_review where (contact_a = ${id} or contact_b = ${id}) and status = 'open'`;
  const fromMerge = sp.from ? Number(sp.from) : null;

  const emails = [...new Set(links.map((l) => l.email_norm).filter(Boolean))];
  const phones = [...new Set(links.map((l) => l.phone_norm).filter(Boolean))];
  const nSources = new Set(links.map((l) => l.source_name)).size;

  return (
    <div className="space-y-5">
      {fromMerge && (
        <div className="rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm">
          You opened <b>#{fromMerge}</b>. That id was merged into this contact, and it still resolves here: nothing that pointed at
          the old number is broken.
        </div>
      )}

      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{p.display_name ?? "(no name on file)"}</h1>
        <span className="text-stone-500 tabular-nums">CRM id #{p.contact_id}</span>
        <Badge tone={LIFECYCLE_TONE[p.lifecycle_stage]}>{p.lifecycle_stage}</Badge>
        <Consent channel="email" granted={p.email_consent} reachable={!!p.email_norm} />
        <Consent channel="sms" granted={p.sms_consent} reachable={/^\+34[67]/.test(p.phone_norm ?? "")} />
        {p.in_holdout && <Badge>control group</Badge>}
      </div>
      <p className="-mt-3 text-sm text-stone-600">
        {links.length} source record{links.length === 1 ? "" : "s"} from {nSources} source{nSources === 1 ? "" : "s"} resolved into this one person.
        {p.reachable_email || p.reachable_sms ? " Can be included in audiences." : " Not reachable on any channel: excluded from every audience."}
      </p>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Identity">
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-sm">
            <dt className="text-stone-500">Primary email</dt><dd>{p.email_norm ?? "—"}</dd>
            <dt className="text-stone-500">All emails</dt><dd>{emails.length ? emails.join(", ") : "—"}</dd>
            <dt className="text-stone-500">Primary phone</dt><dd className="tabular-nums">{p.phone_norm ?? "—"}</dd>
            <dt className="text-stone-500">All phones</dt><dd className="tabular-nums">{phones.length ? phones.join(", ") : "—"}</dd>
            <dt className="text-stone-500">Postcode</dt><dd>{p.postcode ? `${p.postcode} ${p.city ?? ""}` : "—"}</dd>
            <dt className="text-stone-500">First seen</dt><dd>{day(p.first_seen_at)}</dd>
          </dl>
        </Card>
        <Card title="Derived (computed, never typed)">
          <dl className="grid grid-cols-[9rem_1fr] gap-y-1 text-sm">
            <dt className="text-stone-500">Total spend</dt><dd>{eur(p.total_spend_eur)} <span className="text-stone-500">({eur(p.spend_12m_eur)} last 12m)</span></dd>
            <dt className="text-stone-500">Paid transactions</dt><dd>{int(p.paid_count)} <span className="text-stone-500">({p.orders_count} orders · {p.services_count} services)</span></dd>
            <dt className="text-stone-500">Group rides</dt><dd>{int(p.rides_count)}</dd>
            <dt className="text-stone-500">Last seen</dt><dd>{day(p.last_seen_at)} {p.recency_days != null && <span className="text-stone-500">({p.recency_days} days)</span>}</dd>
            <dt className="text-stone-500">Value decile</dt><dd>{p.value_decile ?? "— (never paid)"}</dd>
            <dt className="text-stone-500">Top category</dt><dd>{p.top_category ?? "—"}</dd>
          </dl>
        </Card>
        <Card title="Bike & workshop">
          <dl className="grid grid-cols-[9rem_1fr] gap-y-1 text-sm">
            <dt className="text-stone-500">Bike</dt><dd>{p.bike_model ?? "—"}</dd>
            <dt className="text-stone-500">Last service</dt><dd>{day(p.last_service_at)}</dd>
            <dt className="text-stone-500">Next service due</dt>
            <dd>{p.next_service_due ? <>{day(p.next_service_due)} {new Date(p.next_service_due) < new Date() && <Badge tone="amber">overdue</Badge>}</> : "—"}</dd>
            <dt className="text-stone-500">Usual day</dt><dd>{p.preferred_isodow ? WEEKDAYS[p.preferred_isodow] : "—"}</dd>
          </dl>
        </Card>
      </div>

      <Card title="Sources resolved into this contact" right={<Link href="/identity" className="text-xs underline text-stone-500">how matching works</Link>}>
        <div className="overflow-x-auto">
          <table className="data">
            <thead>
              <tr><th>Source</th><th>Record</th><th>Pass · method</th><th className="num">Score</th><th>Name as typed</th><th>Email as typed</th><th>Phone as typed</th><th>Date as typed</th></tr>
            </thead>
            <tbody>
              {links.map((l) => (
                <tr key={l.link_id}>
                  <td><Badge tone={SOURCE_TONE[l.source_name as keyof typeof SOURCE_TONE]}>{l.source_name}</Badge></td>
                  <td className="whitespace-nowrap">{l.source_record_id} <span className="text-stone-400">row {l.source_row_no}</span></td>
                  <td className="whitespace-nowrap">{PASS_LABEL[l.pass]} <span className="text-stone-500">· {l.match_method}</span></td>
                  <td className="num">{Number(l.match_score).toFixed(1)}</td>
                  <td><code className="text-xs whitespace-pre">{JSON.stringify(l.raw_name ?? "")}</code></td>
                  <td><code className="text-xs whitespace-pre">{l.source_name === "workshop" ? "(no field)" : JSON.stringify(l.raw_email ?? "")}</code></td>
                  <td><code className="text-xs whitespace-pre">{JSON.stringify(l.raw_phone ?? "")}</code></td>
                  <td><code className="text-xs">{l.raw_date}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-stone-500">
          Values in quotes are exactly what arrived (raw source tables are never cleaned). Score 0 = this row started the contact.
        </p>
      </Card>

      {(merges.length > 0 || reviews.length > 0) && (
        <Card title="Merge history & open questions">
          <ul className="text-sm space-y-1">
            {merges.map((m) => (
              <li key={m.merge_id}>
                {Number(m.survivor_id) === id ? <>Absorbed <Link className="underline" href={`/contacts/${m.merged_id}`}>#{m.merged_id}</Link></> : <>Was merged into #{m.survivor_id}</>}
                {" "}by <code>{m.rule}</code> on {day(m.merged_at)} {m.flagged && <Badge tone="amber">flagged</Badge>} {m.status === "undone" && <Badge>undone {day(m.undone_at)}</Badge>}
              </li>
            ))}
            {reviews.map((r) => (
              <li key={r.review_id}>
                Possible same person as <Link className="underline" href={`/contacts/${Number(r.contact_a) === id ? r.contact_b : r.contact_a}`}>#{Number(r.contact_a) === id ? r.contact_b : r.contact_a}</Link>{" "}
                (same name + postcode) — <Link className="underline" href="/identity#review">waiting for review</Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title={`Timeline · ${timeline.length} interactions from all sources`}>
            <table className="data">
              <thead><tr><th>Date</th><th>What</th><th>Detail</th><th>Source</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {timeline.map((t) => (
                  <tr key={`${t.source_name}-${t.source_record_id}`}>
                    <td className="whitespace-nowrap">{day(t.occurred_at)}</td>
                    <td>{{ web_order: "Online order", workshop_service: "Workshop service", ride_signup: "Group ride" }[t.type as string]}</td>
                    <td className="text-stone-600">{t.product}{t.category ? <span className="text-stone-400"> · {t.category}</span> : null}</td>
                    <td><Badge tone={SOURCE_TONE[t.source_name as keyof typeof SOURCE_TONE]}>{t.source_name}</Badge> <span className="text-xs text-stone-400">{t.source_record_id}</span></td>
                    <td className="num">{t.amount_eur != null ? eur(t.amount_eur) : "—"}</td>
                  </tr>
                ))}
                {timeline.length === 0 && <tr><td colSpan={5} className="text-stone-500">No dated interactions (the source date could not be parsed).</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
        <Card title="Consent history">
          <ul className="space-y-2 text-sm">
            {consents.map((c, i) => (
              <li key={i}>
                <Consent channel={c.channel} granted={c.granted} /> <span className="text-stone-500">{day(c.captured_at)} · {c.source_name}</span>
                <div className="text-xs text-stone-500">{c.wording}</div>
              </li>
            ))}
            {consents.length === 0 && <li className="text-stone-500">No consent statement on file: not contactable.</li>}
          </ul>
          <p className="mt-3 text-xs text-stone-500">The most recent statement per channel wins.</p>
        </Card>
      </div>
    </div>
  );
}
