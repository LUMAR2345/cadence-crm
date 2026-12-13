import { connection } from "next/server";
import { EMPTY } from "@/lib/segments";
import { PageTitle } from "@/lib/ui";
import Builder from "../builder";

export default async function NewSegment() {
  await connection();
  return (
    <div>
      <PageTitle title="New segment">Combine criteria; the count updates as you type. Saving stores the rule.</PageTitle>
      <Builder initial={EMPTY} meta={{ id: null, name: "", description: "", activation: "" }} />
    </div>
  );
}
