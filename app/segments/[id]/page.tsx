import { notFound } from "next/navigation";
import { live } from "@/lib/db";
import { parseCriteria } from "@/lib/segments";
import { PageTitle, day } from "@/lib/ui";
import Builder from "../builder";

export default async function SegmentPage({ params }: PageProps<"/segments/[id]">) {
  const sql = await live();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [s] = await sql`select segment_id::int as id, name, description, activation, criteria, updated_at from segment where segment_id = ${id}`;
  if (!s) notFound();
  return (
    <div>
      <PageTitle title={s.name}>
        Reopened from its saved rule (last saved {day(s.updated_at)}). The count is recomputed now, so it may differ from the day it was saved.
      </PageTitle>
      <Builder initial={parseCriteria(s.criteria)} meta={{ id: s.id, name: s.name, description: s.description ?? "", activation: s.activation ?? "" }} />
    </div>
  );
}
