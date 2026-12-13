import Link from "next/link";
import { live } from "@/lib/db";
import { Card, PageTitle, Stat, int, pct } from "@/lib/ui";

export default async function Overview() {
  const sql = await live();
  const [t] = await sql`
    select (select count(*) from contact_source_link)::int as rows,
           (select count(*) from contact where merged_into is null)::int as people,
           (select count(*) from contact_profile where reachable_email or reachable_sms)::int as reachable,
           (select count(*) from identity_review where status = 'open')::int as review_open`;
  const [byStage] = await sql`
    select count(*) filter (where lifecycle_stage = 'prospect')::int as prospect,
           count(*) filter (where lifecycle_stage = 'customer')::int as customer,
           count(*) filter (where lifecycle_stage = 'repeat')::int as repeat,
           count(*) filter (where lifecycle_stage = 'lapsed')::int as lapsed
    from contact_profile`;
  const [src] = await sql`
    select (select count(*) from src_webshop_order)::int as webshop,
           (select count(*) from src_workshop_ticket)::int as workshop,
           (select count(*) from src_ride_signup)::int as rides`;

  return (
    <div className="space-y-6">
      <PageTitle title="Why this CRM exists" />
      <Card>
        <p className="max-w-3xl text-[15px] leading-relaxed">
          <strong>Cadence Bike Works</strong> is a (fictional) bike shop and repair workshop in Madrid. The same cyclist reaches it
          three ways: they <em>buy online</em> (the webshop knows them by email), they <em>bring their bike to the workshop</em> (the
          till knows them by name and phone, and has no email field at all), and they <em>join the free weekend group rides</em> (a
          signup form with email, mobile and a marketing tick-box). Each system has its own id and its own idea of who somebody is.
          So today the shop holds {int(t.rows)} records and believes it has that many customers, when it actually has about{" "}
          {int(t.people)} people. It cannot see that the woman who services her gravel bike every spring is the one who bought it
          online; it cannot remind anyone that their 6-month service is due, because the workshop has the phones and the webshop has
          the emails; and it cannot prove who agreed to be contacted. This CRM gives every cyclist one id of its own, hangs all three
          histories and every consent off that id, and turns that into audiences the shop can act on on Monday: service reminders to
          fill quiet workshop weeks, free-ride regulars converted into buyers, and nobody emailed who never said yes.
        </p>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Source records" value={int(t.rows)} sub={`webshop ${src.webshop} · workshop ${src.workshop} · rides ${src.rides}`} />
        <Stat label="People (unique CRM ids)" value={int(t.people)} sub={`${(t.rows / t.people).toFixed(1)} records per person`} />
        <Stat label="Reachable with consent" value={int(t.reachable)} sub={`${pct(t.reachable, t.people)} of people · email or SMS`} />
        <Stat label="Waiting for human review" value={int(t.review_open)} sub={<Link className="underline" href="/identity">pass-4 queue →</Link>} />
      </div>

      <Card title="Lifecycle">
        <div className="grid gap-4 sm:grid-cols-4 text-sm">
          {(["prospect", "customer", "repeat", "lapsed"] as const).map((s) => (
            <div key={s}>
              <div className="text-xl font-semibold tabular-nums">{int(byStage[s])}</div>
              <div className="text-stone-600 capitalize">{s}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-stone-500">
          Rule (computed from interactions, never typed in): <b>prospect</b> = never paid (rides only) · <b>lapsed</b> = last paid
          purchase or service over 365 days ago · <b>customer</b> = one paid transaction · <b>repeat</b> = two or more.
        </p>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Where to look">
          <ul className="list-disc pl-5 text-sm space-y-1">
            <li><Link className="underline" href="/contacts">Contacts</Link>: search anyone; open one to see three sources on one timeline.</li>
            <li><Link className="underline" href="/segments">Segments</Link>: rules with a live count, saved as definitions, exported as CSV.</li>
            <li><Link className="underline" href="/identity">Identity rule</Link>: the five passes, their counts, flagged merges and the review queue.</li>
            <li><Link className="underline" href="/quality">Data quality</Link>: six numbers, each with its denominator and its SQL.</li>
          </ul>
        </Card>
        <Card title="Built with">
          <p className="text-sm text-stone-600">
            Next.js on Vercel · Postgres on Supabase · raw sources kept untouched in <code>src_*</code> tables · every join recorded in{" "}
            <code>contact_source_link</code> · consent enforced inside the database view every audience reads from.
          </p>
        </Card>
      </div>
    </div>
  );
}
