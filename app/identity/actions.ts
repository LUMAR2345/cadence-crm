"use server";

import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";

/** A human confirmed a pass-4 candidate: merge, oldest id survives, the other id keeps pointing at it. */
export async function approveReview(formData: FormData) {
  const reviewId = Number(formData.get("review_id"));
  await sql.begin(async (tx) => {
    const [r] = await tx`select contact_a, contact_b, status from identity_review where review_id = ${reviewId} for update`;
    if (!r || r.status !== "open") return;
    const [{ a, b }] = await tx`select resolve_contact_id(${r.contact_a}) as a, resolve_contact_id(${r.contact_b}) as b`;
    if (Number(a) !== Number(b)) {
      const [s, m] = Number(a) < Number(b) ? [a, b] : [b, a];
      await tx`select merge_contacts(${s}, ${m}, 'pass4_confirmed_by_reviewer', false)`;
    }
    await tx`update identity_review set status = 'merged', decided_at = now() where review_id = ${reviewId}`;
    await tx`update contact c set lifecycle_stage = p.lifecycle_stage from contact_profile p where p.contact_id = c.contact_id and c.lifecycle_stage <> p.lifecycle_stage`;
  });
  revalidatePath("/identity");
}

export async function rejectReview(formData: FormData) {
  const reviewId = Number(formData.get("review_id"));
  await sql`update identity_review set status = 'kept_separate', decided_at = now() where review_id = ${reviewId} and status = 'open'`;
  revalidatePath("/identity");
}

/** Undo a merge exactly (see undo_merge in supabase/functions.sql). The pair is then blocked from re-merging. */
export async function undoMerge(formData: FormData) {
  const mergeId = Number(formData.get("merge_id"));
  await sql.begin(async (tx) => {
    await tx`select undo_merge(${mergeId})`;
    await tx`update contact c set lifecycle_stage = p.lifecycle_stage from contact_profile p where p.contact_id = c.contact_id and c.lifecycle_stage <> p.lifecycle_stage`;
  });
  revalidatePath("/identity");
}
