# Data model · Cadence Bike Works CRM

## What a customer is

**A customer is one person (a cyclist).** It is not a household or a bike. Prospects and customers live in the **same table**, and a lifecycle field tells them apart. A person who only comes to the free rides is a prospect, and they have to be in the CRM for the funnel to be visible. The bike is an attribute of the person, derived from their workshop tickets. Households are deliberately *not* modelled, because a shared family phone is exactly the case the identity rule has to keep apart.

## Diagram

```mermaid
erDiagram
  contact {
    bigint contact_id PK "minted by the CRM, never changes"
    text email_norm UK "matching key, not the PK"
    text phone_norm
    text display_name
    text postcode
    text lifecycle_stage "prospect|customer|repeat|lapsed (derived)"
    bigint merged_into FK "dead ids point at the survivor"
  }
  contact_source_link {
    bigint link_id PK
    bigint contact_id FK
    text source_name "webshop|workshop|rides"
    int source_row_no "UNIQUE with source_name"
    int pass "0-5"
    text match_method
    numeric match_score
  }
  interaction {
    bigint interaction_id PK
    bigint contact_id FK
    bigint link_id FK
    timestamptz occurred_at
    text type "web_order|workshop_service|ride_signup"
    numeric amount_eur
  }
  consent_event {
    bigint consent_id PK
    bigint contact_id FK
    text channel "email|sms"
    bool granted
    timestamptz captured_at
    text wording
  }
  merge_log { bigint merge_id PK  bigint survivor_id FK  bigint merged_id FK  bigint_array moved_link_ids  text status }
  identity_review { bigint review_id PK  bigint contact_a FK  bigint contact_b FK  text status }
  segment { bigint segment_id PK  jsonb criteria "the rule, never the rows" }
  src_webshop_order { int row_no PK  text order_id  text customer_email  text phone }
  src_workshop_ticket { int row_no PK  text ticket_id  text customer_name  text phone }
  src_ride_signup { int row_no PK  text signup_id  text email  text mobile }

  contact ||--o{ contact_source_link : "1 person : many source rows"
  contact ||--o{ interaction : "1 : many"
  contact ||--o{ consent_event : "1 : many"
  contact_source_link ||--o{ interaction : "1 : 0..1"
  contact_source_link }o--|| src_webshop_order : "0..1 : 1"
  contact_source_link }o--|| src_workshop_ticket : "0..1 : 1"
  contact_source_link }o--|| src_ride_signup : "0..1 : 1"
  contact ||--o{ merge_log : "survivor / merged"
  contact ||--o{ identity_review : "candidate pair"
```

## The tables, in words

- **Raw sources** (`src_webshop_order`, `src_workshop_ticket`, `src_ride_signup`) keep one row per line of the file, with every value stored as **text, exactly as it arrived**. Nothing is cleaned in place. The key is the line number, because the webshop export contains duplicate `order_id`s, so the source's own id cannot be a key.
- **`contact`** has one row per human. `contact_id` is minted here, in order of first appearance, and never changes. Email and phone are **matching keys**: people change them, share them (a family phone) and hold several (12 people in this data have two emails), and the workshop has no email at all.
- **`contact_source_link`** is the join, and the join is a decision. Each source row resolves to **at most one** contact (`unique(source_name, source_row_no)`). Each row records the pass, the method and the score that decided it, plus the normalised identifiers it carried. The source tables **never point at a contact directly**.
- **`interaction`** holds everything the person did, from all three sources. It has one row per source record (`unique(source_name, source_record_id)`, so the 15 duplicate lines cannot become 15 extra purchases). Each row points at the contact and at the link that produced it.
- **`consent_event`** holds every yes/no the person gave, with channel, date, source and the exact wording. Current consent is the **latest statement per channel**. Email consent comes from the webshop checkout box and the ride form; SMS consent comes from the workshop ticket box.
- **`merge_log`** records every merge and exactly which links moved, so `undo_merge()` can reverse it. The losing id stays in `contact` with `merged_into` set, so any old reference still resolves (`resolve_contact_id()`).
- **`identity_review`** is the pass-4 queue, plus the record of pairs a human decided to keep apart. Pass 3 will never re-merge a pair in that table.
- **`segment`** stores the rule as JSON. Reopening it re-runs the rule.

Derived attributes are **views** (`supabase/views.sql`) and are never typed in by hand: recency, frequency, paid count, total and 12-month spend, value decile, last service, next service due (last service + 180 days), usual weekday, top category, bike model, lifecycle stage, reachability per channel, and a fixed 10% control group (`contact_id % 10 = 0`).

## What is specific to a bike shop

- **Service cycle.** A bike needs a service about every 6 months, so `next_service_due` is the CRM's replenishment trigger.
- **SMS reachability needs a mobile.** Some customers leave a landline at the workshop: that number still works as a matching key, but it cannot receive a text.
- **The bike model** comes from the workshop ticket and is shown on the contact, which helps a reviewer decide pass-4 pairs.

## The identity rule and its counts (first run, 1,295 records)

| Pass | Rule | Action | Count |
|---|---|---|---|
| 0 | Identical line in the same export | follow the original, no new interaction | 15 |
| 1 | Same normalised email | attach (high) | 400 attached · 383 started a contact |
| 2 | No email; phone matches exactly one person | attach (high) | 326 attached · 147 started a contact |
| 3 | Two people share a phone, different emails | merge + flag, undoable (medium) | 14 merges |
| 4 | Same first name + first surname + postcode, no shared email/phone | **review queue, never auto-merged** (low) | 43 pairs |
| 5 | No usable email or phone | own contact, counted | 24 |

**1,295 records → 540 people.** Passes run in order, strongest first. A record resolved by an earlier pass, or an earlier run, is never reconsidered, and the whole run is one transaction. Running it twice changes nothing; this was tested.

**What the rule refuses to do, and why:** it never merges on names. Checked against the answer key, name + postcode was right for 34 of 43 pairs, which means 9 different people would have been fused, with their purchases and consents mixed. A duplicate costs a wasted message. A false merge sends one person's offers to another person and breaks consent.
