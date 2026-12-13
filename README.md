# Cadence Bike Works · CRM

**Live app:** `https://cadence-crm-rho.vercel.app` (no login) · **Data:** 100% synthetic. Cadence Bike Works is fictional, and every person is invented with `example.com` emails.

## The business and the problem

Cadence Bike Works is a small bike shop and repair workshop in Madrid. The same cyclist reaches it in three ways:

| Source | What it is | How it knows the person |
|---|---|---|
| **Webshop** | online orders (bikes, parts, clothing, nutrition) | email; phone on about half of the orders |
| **Workshop** | repair tickets at the counter | name + phone. **The till has no email field** |
| **Group rides** | free weekend ride signup form | email + mobile + a marketing tick-box |

Each system has its own id. So the shop had **1,295 records and thought it had 1,295 customers. It actually has about 540 people.** It could not see that the person who services a gravel bike every spring is the same person who bought it online. It could not remind anyone that a 6-month service was due, because the phones are in the workshop and the emails are in the webshop. It also could not prove who had agreed to be contacted.

This CRM gives every cyclist **one id of its own**. All three histories and every consent statement hang off that id, and the result is audiences the shop can use on Monday.

## The model in one picture

```mermaid
erDiagram
  contact ||--o{ contact_source_link : "resolved from"
  contact ||--o{ interaction : "did"
  contact ||--o{ consent_event : "said yes/no"
  contact |o--o| contact : "merged_into"
  contact_source_link }o--|| src_webshop_order : "row"
  contact_source_link }o--|| src_workshop_ticket : "row"
  contact_source_link }o--|| src_ride_signup : "row"
  contact_source_link ||--o{ interaction : "produced"
```

The raw sources are stored exactly as they arrived. A source row reaches a person **only through the link table**, which records the rule that made each join. Full model: [`docs/data-model.md`](docs/data-model.md).

## The identity rule in five lines

1. **Same email** (trimmed, lowercased) → same person. *(400 records attached)*
2. **No email, same phone** (normalised to +34…) → same person. *(326 attached)*
3. **Two people share a phone but have different emails** → merged, **flagged**, and undoable. *(14 merges: 12 right, 2 were family phones)*
4. **Same first name + first surname + postcode, nothing else in common** → **never merged automatically**; goes to a human review queue. *(43 pairs: 34 were really the same person, 9 were namesakes)*
5. **Nothing usable** → the record becomes its own contact and is counted. *(24 records)*

Exact duplicate lines in an export (15) follow their original and never become a second purchase.
**Result: 1,295 records → 540 people.** Checked against the synthetic answer key (504 real people): 3 contacts wrongly mix two people, and 33 people are still split, mostly web buyers who left no phone and then visited the workshop, where no email is taken.

## The six quality numbers (on first load)

| Number | Figure | Share |
|---|---|---|
| Contacts with a usable email | 369 / 540 | 68% |
| Contacts with marketing consent | 322 / 540 | 60% |
| Duplicate records found and merged | 755 / 1,295 records | 58% |
| Records left unresolved (no email or phone) | 24 / 1,295 | 2% |
| Contacts with no interaction in 24 months | 75 / 540 | 14% * |
| Contacts reachable on no channel | 228 / 540 | 42% |

\* Time-based numbers are computed against today's date, so they move as time passes. The identity numbers are reproducible: run the scripts again and you get exactly these.

## What the shop can do now

Six segments are saved as **rules** (not lists), each with a live count and a CSV export. The two lead segments and the journey are in [`docs/activation-plan.md`](docs/activation-plan.md):

- **Service due**: last workshop visit 150–240 days ago, SMS consent. This is the journey trigger, with a 10% control group.
- **Ride regulars who never bought**: free-ride prospects with email consent. This is the only audience where a discount is justified.

Consent is enforced inside the database view that every audience reads from. No screen offers a way to include someone who did not say yes.

## What I would build next

1. Add an email field and the consent tick-box to the workshop ticket. That fixes the biggest identity gap and the biggest reachability gap in one change.
2. Clear the 42 open review pairs, then measure how often reviewers say "same person" before considering any automation.
3. Schedule the resolution job, so new rows from the three systems resolve automatically.

---

### Run it yourself

```bash
npm install
cp .env.example .env.local      # put your Supabase connection string in DATABASE_URL
npm run db:all                  # create tables, load CSVs, resolve identities, save segments
npm run dev                     # http://localhost:3000
npm test                        # normalisation unit tests
```

Deployment: import the repo in Vercel, add `DATABASE_URL` under Settings → Environment Variables, then redeploy.
Stack: Next.js (App Router) · Postgres on Supabase · Vercel. All SQL is in [`supabase/`](supabase/), and the resolution routine is in [`scripts/resolve.mts`](scripts/resolve.mts). AI use is declared in [`docs/ai-log.md`](docs/ai-log.md).
