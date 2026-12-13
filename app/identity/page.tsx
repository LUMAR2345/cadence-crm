import Link from "next/link";
import { live } from "@/lib/db";
import { Badge, Card, PageTitle, day, int } from "@/lib/ui";
import { approveReview, rejectReview, undoMerge } from "./actions";

export default async function Identity() {
  const sql = await live();
  const byPass = await sql`select pass, match_method, count(*)::int as n from contact_source_link group by 1, 2 order by 1, 2`;
  const [t] = await sql`
    select (select count(*) from contact_source_link)::int as rows,
           (select count(*) from contact where merged_into is null)::int as live,
           (select count(*) from contact where merged_into is not null)::int as dead,
           (select count(*) from merge_log where status = 'active' and flagged)::int as flagged_active,
           (select count(*) from identity_review where status = 'open')::int as open,
           (select count(*) from identity_review where status = 'merged')::int as approved,
           (select count(*) from identity_review where status = 'kept_separate')::int as rejected,
           (select count(*) from (select contact_id from contact_source_link group by 1 having count(*) = 1) x)::int as singletons,
           (select count(*) from identity_review where rule = 'pass4_name_postcode')::int as p4`;
  const [run] = await sql`select run_id, finished_at, stats from ingest_run where finished_at is not null and (stats->>'rows_processed')::int > 0 order by run_id desc limit 1`;
  const merges = await sql`
    select m.*, s.display_name as s_name, s.email_norm as s_email, x.display_name as m_name, x.email_norm as m_email,
           (select phone_norm from contact_source_link where link_id = any(m.moved_link_ids) and phone_norm is not null limit 1) as shared_phone
    from merge_log m join contact s on s.contact_id = m.survivor_id join contact x on x.contact_id = m.merged_id
    order by m.status, m.merge_id`;
  const reviews = await sql`
    select r.review_id, r.evidence, r.created_at,
           a.contact_id as a_id, a.display_name as a_name, a.email_norm as a_email, a.phone_norm as a_phone, a.postcode as a_pc,
           a.in_webshop as a_web, a.in_workshop as a_wsh, a.in_rides as a_rides, a.last_seen_at as a_seen, a.bike_model as a_bike,
           b.contact_id as b_id, b.display_name as b_name, b.email_norm as b_email, b.phone_norm as b_phone, b.postcode as b_pc,
           b.in_webshop as b_web, b.in_workshop as b_wsh, b.in_rides as b_rides, b.last_seen_at as b_seen, b.bike_model as b_bike
    from identity_review r
    join contact_profile a on a.contact_id = r.contact_a
    join contact_profile b on b.contact_id = r.contact_b
    where r.status = 'open' order by r.review_id`;

  const count = (pass: number, method?: string) => byPass.filter((r) => r.pass === pass && (!method || r.match_method === method)).reduce((s, r) => s + r.n, 0);
  const st = (run?.stats ?? {}) as Record<string, number>;
  const srcs = (w: boolean, k: boolean, r: boolean) => [w && "web", k && "workshop", r && "rides"].filter(Boolean).join(" · ");

  return (
    <div className="space-y-6">
      <PageTitle title="The identity rule">
        How the CRM decides that two records are the same person. Strongest evidence first; a record resolved by an earlier pass is
        never looked at again; every decision is written to <code>contact_source_link</code> with the pass that made it.
      </PageTitle>

      <Card title="The rule, in five passes">
        <table className="data">
          <thead><tr><th>Pass</th><th>Rule</th><th>Confidence → action</th><th className="num">Records</th></tr></thead>
          <tbody>
            <tr><td>0</td><td>Exactly the same line twice in one export</td><td>Certain → same contact, no second purchase</td><td className="num">{int(count(0))}</td></tr>
            <tr><td>1</td><td>Same email after trimming + lowercasing</td><td>High → attach automatically</td>
              <td className="num">{int(count(1, "email_exact"))} attached<br /><span className="text-stone-500">{int(count(1, "new_contact"))} started a contact</span></td></tr>
            <tr><td>2</td><td>Record has no email; same phone (normalised to +34…) as exactly one person</td><td>High → attach automatically</td>
              <td className="num">{int(count(2, "phone_exact"))} attached<br /><span className="text-stone-500">{int(count(2, "new_contact"))} started a contact</span></td></tr>
            <tr><td>3</td><td>Two people share a phone but have <em>different</em> emails</td><td>Medium → merge, <b>flag</b>, keep undoable</td>
              <td className="num">{int(merges.filter((m) => String(m.rule).startsWith("pass3")).length)} merges</td></tr>
            <tr><td>4</td><td>Same first name + first surname + postcode, nothing else in common</td><td>Low → <b>never merged automatically</b>; queued for a person</td>
              <td className="num">{int(t.p4)} pairs</td></tr>
            <tr><td>5</td><td>No usable email or phone at all</td><td>— → its own contact, counted</td><td className="num">{int(count(5))}</td></tr>
          </tbody>
        </table>
        <div className="mt-4 rounded bg-stone-50 p-3 text-sm leading-relaxed">
          <b>The sentence:</b> of {int(t.rows)} source records, {int(count(1, "email_exact"))} matched an existing person on email,{" "}
          {int(count(2, "phone_exact"))} on phone, {int(merges.filter((m) => String(m.rule).startsWith("pass3")).length)} pairs of people were merged on a shared phone and flagged,{" "}
          {int(t.p4)} look-alike pairs went to review, {int(count(0))} were duplicate lines, and{" "}
          {int(count(5))} carried nothing to match on. Result: <b>{int(t.live)} people</b>, of whom {int(t.singletons)} appear in only one record.
        </div>
        <ul className="mt-3 list-disc pl-5 text-xs text-stone-600 space-y-1">
          <li>The CRM id is minted here and never changes. Email and phone are <em>matching keys</em>, never the primary key: people change them, share them, and have several.</li>
          <li>Why pass 4 never merges on its own: in this data, name + postcode was right for most pairs but wrong for some (namesakes). A wrong automatic merge mixes two people&apos;s purchases and consents, which is worse than a duplicate.</li>
          <li>Why pass 3 is flagged: a shared phone is usually one person with two emails, but sometimes a family number. The flag and the undo exist for that case.</li>
          <li>Emails are not &quot;cleaned&quot; beyond trim + lowercase (no removal of dots or +tags): that would be guessing.</li>
        </ul>
        {run && <p className="mt-2 text-xs text-stone-500">Last resolution run #{run.run_id} on {day(run.finished_at)}: processed {int(st.rows_processed)} new records. Re-running processes nothing twice.</p>}
      </Card>

      <Card title={`Merges made by the CRM (${merges.length})`} right={<span className="text-xs text-stone-500">{t.dead} ids now point at a survivor</span>}>
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Survivor</th><th>Merged id</th><th>Rule</th><th>Shared phone</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {merges.map((m) => (
                <tr key={m.merge_id}>
                  <td><Link className="underline" href={`/contacts/${m.survivor_id}`}>#{m.survivor_id}</Link> {m.s_name}<div className="text-xs text-stone-500">{m.s_email}</div></td>
                  <td>#{m.merged_id} {m.m_name}<div className="text-xs text-stone-500">{m.m_email}</div></td>
                  <td><code className="text-xs">{m.rule}</code> {m.flagged && <Badge tone="amber">flagged</Badge>}</td>
                  <td className="tabular-nums text-xs">{m.shared_phone ?? "—"}</td>
                  <td>{m.status === "active" ? <Badge tone="green">active</Badge> : <Badge>undone {day(m.undone_at)}</Badge>}</td>
                  <td>
                    {m.status === "active" && (
                      <form action={undoMerge}>
                        <input type="hidden" name="merge_id" value={m.merge_id} />
                        <button className="rounded border border-stone-300 px-2 py-0.5 text-xs hover:bg-stone-100">Undo merge</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-stone-500">Undo moves back exactly the records that moved (stored in <code>merge_log.moved_link_ids</code>), revives the old id, and blocks the pair from being merged again.</p>
      </Card>

      <Card title={`Review queue · pass 4 (${reviews.length} open · ${t.approved} merged · ${t.rejected} kept separate)`}>
        <div id="review" className="overflow-x-auto">
          <table className="data">
            <thead><tr><th>Name · postcode</th><th>Contact A</th><th>Contact B</th><th>Decision</th></tr></thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r.review_id}>
                  <td className="whitespace-nowrap">{r.evidence?.name_key}<div className="text-xs text-stone-500">{r.evidence?.postcode}</div></td>
                  {(["a", "b"] as const).map((x) => (
                    <td key={x}>
                      <Link className="underline" href={`/contacts/${r[`${x}_id`]}`}>#{r[`${x}_id`]} {r[`${x}_name`]}</Link>
                      <div className="text-xs text-stone-600">{r[`${x}_email`] ?? "no email"} · {r[`${x}_phone`] ?? "no phone"}</div>
                      <div className="text-xs text-stone-500">{srcs(r[`${x}_web`], r[`${x}_wsh`], r[`${x}_rides`])} · bike {r[`${x}_bike`] ?? "—"} · seen {day(r[`${x}_seen`])}</div>
                    </td>
                  ))}
                  <td className="whitespace-nowrap">
                    <div className="flex gap-1">
                      <form action={approveReview}><input type="hidden" name="review_id" value={r.review_id} /><button className="rounded bg-stone-900 px-2 py-1 text-xs text-white">Same: merge</button></form>
                      <form action={rejectReview}><input type="hidden" name="review_id" value={r.review_id} /><button className="rounded border border-stone-300 px-2 py-1 text-xs">Different</button></form>
                    </div>
                  </td>
                </tr>
              ))}
              {reviews.length === 0 && <tr><td colSpan={4} className="text-stone-500">Nothing waiting.</td></tr>}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">Same first name + first surname and same postcode, but no email or phone in common. Look at the bike, the sources and the dates before deciding.</p>
        </div>
      </Card>
    </div>
  );
}
