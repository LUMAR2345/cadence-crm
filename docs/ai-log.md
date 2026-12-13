# AI log

> **DRAFT. Rewrite in your own words before handing in.** Everything below really happened while this repository was built with an AI assistant. Keep what is true for you, add your own episodes, and delete this box.

**Tools used:** Claude (Anthropic) for the synthetic-data generator, the normalisation functions and tests, the SQL schema and views, the resolution script, the Next.js screens, and first drafts of the documentation. Decisions I made and checked myself: *[fill in, e.g. the business, what a customer is, the pass order, refusing name-based merges, the 10% control group, the export fields]*.

## What I asked for and got straight away
- Normalisation functions that return `null` instead of guessing, with tests for the ugly cases (31/02/2025, "n/a" in an email field, seven phone formats). All 11 tests passed first time.
- The schema shape from the brief, adapted to three bike-shop sources, with raw values kept as text.
- The screens, once the model and the numbers were settled.

## What it got confidently wrong, and how I caught it
**The defect list was not true.** The generator's own answer key said the 3 "household" pairs (two different people sharing one family mobile) would *all* be merged by pass 3 and could then be undone. When I compared the CRM against the answer key, there were 3 contacts mixing two people, but pass 3 had flagged only **2** merges between different people. I traced the third pair on the contact screen: one family member's ride signup had a **blank email** (a different injected defect), so the row had only the shared phone. Pass 2 ("no email, same phone → attach automatically, high confidence") attached it to the wrong person, and **without a flag**. Two defects that had been designed separately combined into a case the rule handles badly. I left the rule as it is and wrote the weakness down: a shared phone is only medium evidence even when there is no email, so pass 2 should probably be flagged as well.

A smaller one of the same kind: the list said 10 web orders had a blank email, but the quality panel said 11. The extra one was an exact-duplicate line copied from a blank-email order. Each defect was counted on its own, and the counts were added up as if they could not overlap.

## What I wrote or fixed by hand
- **Name matching for pass 4.** The first version compared full normalised names. One of the injected defects writes only the first surname ("Elena Hernández" against "Elena Hernández Serrano"), and Spanish names usually carry two. I changed the key to *first name + first surname + postcode*.
- **Never auto-merging pass 4.** I measured it against the answer key: 34 of 43 pairs were the same person and 9 were namesakes. 79% looks good, but it means 9 people would have had someone else's purchases and consents. It stays a review queue.
- **Framework version.** The generated pages failed `next build` with a "blocking prerender" error, because this version of Next.js has Cache Components on by default and the code was written for the older behaviour. Fixed by putting the live pages inside a `<Suspense>` boundary.
- **Scripts.** Top-level `await` failed in `.ts` scripts (compiled as CommonJS), so I renamed them `.mts`. A page that ran six segment counts in parallel (`Promise.all`) broke on the local test database, so I made them run one after another, which is also gentler on Supabase's pooler.

## One thing I understand now that I didn't before
*[Write your own. Suggestion: why the link table matters. It is what let me answer "why is #79 two people?" and undo it exactly, because the merge log lists precisely which source rows moved.]*
