import { live } from "@/lib/db";
import { Card, PageTitle, int, pct } from "@/lib/ui";

// The SQL behind each number (the full view is in supabase/views.sql → data_quality)
const SQL: Record<number, string> = {
  1: "select count(*) from contact_profile where email_norm is not null",
  2: "select count(*) from contact_profile where email_consent or sms_consent",
  3: "(select count(*) from contact_source_link) - (select count(*) from contact_profile)",
  4: "select count(*) from contact_source_link where email_norm is null and phone_norm is null and pass <> 0",
  5: "select count(*) from contact_profile where last_seen_at is null or last_seen_at < now() - interval '24 months'",
  6: "select count(*) from contact_profile where not reachable_email and not reachable_sms",
};
const ACTION: Record<number, string> = {
  1: "Ask for an email at the workshop counter: it is where most of the gap comes from (the till has no email field).",
  2: "The real ceiling for every campaign. Add the consent tick-box to the workshop ticket as well as the webshop.",
  3: "This is what the CRM bought on day one: the shop was counting these records as extra customers.",
  4: "Make phone OR email mandatory on workshop tickets; these records can never be matched or contacted.",
  5: "Don't pay to market to them: run one reactivation, then suppress.",
  6: "Identity-capture and re-permission segments target exactly this group.",
};
const LABEL: Record<string, string> = {
  email_missing: "email empty", email_unusable: "email not an email", phone_missing: "phone empty", phone_unusable: "phone not a valid Spanish number",
  date_unusable: "date impossible / unknown format", amount_unusable: "amount unreadable", phone_in_name_field: "phone typed into the name field",
};

export default async function Quality() {
  const sql = await live();
  const metrics = await sql`select ord, metric, value::int as value, denominator::int as denominator, denominator_label, why from data_quality order by ord`;
  const [acc] = await sql`select true_people::int, live_contacts::int, contacts_mixing_people::int, people_split_across_contacts::int from identity_accuracy`;
  const [run] = await sql`select stats from ingest_run where finished_at is not null and (stats->>'rows_processed')::int > 0 order by run_id desc limit 1`;
  const [rev] = await sql`select count(*) filter (where status = 'open')::int as open from identity_review`;
  const issues = (run?.stats?.normalisation_issues ?? {}) as Record<string, Record<string, number>>;
  const [src] = await sql`select (select count(*) from src_webshop_order)::int as webshop, (select count(*) from src_workshop_ticket)::int as workshop, (select count(*) from src_ride_signup)::int as rides`;

  return (
    <div className="space-y-6">
      <PageTitle title="Data quality">
        Six numbers, each computed live from the data, each shown with its denominator. A figure without a denominator is decoration.
      </PageTitle>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {metrics.map((m) => (
          <div key={m.ord} className="rounded-lg border border-stone-200 bg-white p-4">
            <div className="text-sm font-medium">{m.metric}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-semibold tabular-nums">{int(m.value)}</span>
              <span className="text-stone-500 text-sm">of {int(m.denominator)} {m.denominator_label}</span>
            </div>
            <div className="mt-1 h-1.5 w-full rounded bg-stone-100">
              <div className="h-1.5 rounded bg-stone-700" style={{ width: `${Math.min(100, (100 * m.value) / Math.max(1, m.denominator))}%` }} />
            </div>
            <div className="mt-1 text-sm tabular-nums text-stone-700">{pct(m.value, m.denominator)}</div>
            <p className="mt-2 text-xs text-stone-600">{m.why}</p>
            <p className="mt-1 text-xs"><b>So what:</b> {ACTION[m.ord]}</p>
            <details className="mt-2 text-xs text-stone-500">
              <summary className="cursor-pointer">SQL</summary>
              <code className="block whitespace-pre-wrap mt-1">{SQL[m.ord]}</code>
            </details>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="What normalisation refused (per source)">
          <table className="data">
            <thead><tr><th>Source</th><th>Problem</th><th className="num">Rows</th><th className="num">Share</th></tr></thead>
            <tbody>
              {Object.entries(issues).flatMap(([s, m]) =>
                Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                  <tr key={s + k}>
                    <td>{s}</td><td>{LABEL[k] ?? k}</td><td className="num">{int(n)}</td>
                    <td className="num">{pct(n, src[s as keyof typeof src])}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">
            Normalisers return <i>null</i> instead of guessing. Every null is a finding. The workshop shows 100% &quot;email empty&quot;
            because its till has no email field: that is the size of the identity problem in one line.
          </p>
        </Card>

        <Card title="Is the identity rule right? (checked against the answer key)">
          <p className="text-sm text-stone-600">
            Because the data is synthetic, we know which invented person really produced every record. The rule never sees this
            answer key; it is only used here to measure the rule.
          </p>
          <table className="data mt-2">
            <tbody>
              <tr><td>Real people behind the records</td><td className="num">{int(acc.true_people)}</td></tr>
              <tr><td>Contacts the CRM holds</td><td className="num">{int(acc.live_contacts)}</td></tr>
              <tr><td>Contacts that wrongly mix two people (false merges)</td><td className="num">{int(acc.contacts_mixing_people)}</td></tr>
              <tr><td>People still split across several contacts (missed merges)</td><td className="num">{int(acc.people_split_across_contacts)}</td></tr>
              <tr><td>Look-alike pairs waiting in the review queue</td><td className="num">{int(rev.open)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">
            The missed merges are mostly people who bought online without leaving a phone and then visited the workshop, where no
            email is taken: no shared key exists. Pass 4 puts most of them in the review queue. The false merges come from family phones: pass 3 merges them but flags them, so they can be undone on the Identity page; and a family member who left the email blank is attached by pass 2 on the shared phone alone, which is the weak spot of the rule.
          </p>
        </Card>
      </div>
    </div>
  );
}
