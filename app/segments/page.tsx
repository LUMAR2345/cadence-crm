import Link from "next/link";
import { live } from "@/lib/db";
import { countSegment, describe, parseCriteria } from "@/lib/segments";
import { Badge, PageTitle, day } from "@/lib/ui";

export default async function Segments() {
  const sql = await live();
  const segs = await sql<{ id: number; name: string; description: string | null; activation: string | null; criteria: unknown; is_system: boolean; updated_at: Date }[]>`select segment_id::int as id, name, description, activation, criteria, is_system, updated_at from segment order by is_system desc, segment_id`;
  const rows = [];
  for (const s of segs) rows.push({ ...s, c: parseCriteria(s.criteria), n: await countSegment(sql, parseCriteria(s.criteria)) }); // one at a time: gentle on the pooler

  return (
    <div>
      <PageTitle title="Segments">
        A segment is a saved <b>rule</b>, not a saved list. Every count below was computed just now, so it changes as the data
        changes. Every audience is drawn from people who consented on that channel; there is no way round that from this screen.
      </PageTitle>
      <div className="mb-4"><Link href="/segments/new" className="rounded bg-stone-900 px-3 py-1.5 text-sm text-white">+ New segment</Link></div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((s) => (
          <div key={s.id} className="rounded-lg border border-stone-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Link href={`/segments/${s.id}`} className="font-semibold underline-offset-2 hover:underline">{s.name}</Link>
                <div className="mt-0.5 flex gap-1">
                  <Badge tone={s.c.channel === "email" ? "blue" : "amber"}>{s.c.channel}</Badge>
                  {s.is_system && <Badge>activation plan</Badge>}
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-semibold tabular-nums">{s.n.audience}</div>
                <div className="text-xs text-stone-500">people now</div>
              </div>
            </div>
            {s.description && <p className="mt-2 text-sm text-stone-600">{s.description}</p>}
            <ul className="mt-2 list-disc pl-5 text-xs text-stone-500">{describe(s.c).map((d) => <li key={d}>{d}</li>)}</ul>
            {s.activation && <p className="mt-2 text-xs"><b>Action:</b> {s.activation}</p>}
            <div className="mt-3 flex gap-3 text-sm">
              <Link className="underline" href={`/segments/${s.id}`}>Open & edit</Link>
              <a className="underline" href={`/segments/${s.id}/export`}>Export CSV</a>
              <span className="ml-auto text-xs text-stone-400">rule saved {day(s.updated_at)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
