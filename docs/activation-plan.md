# Activation plan · Cadence Bike Works

All audiences come from the view `audience_member`. It contains only people who said yes on that channel **and** have an address for it (a mobile, for SMS). Consent is therefore not a filter anyone can untick. Counts below are from 13 Dec 2026 and change daily, because the rules are re-run every time.

## Segment 1 · Service due (replenishment)

| | |
|---|---|
| **Data condition** | Last workshop service 150–240 days ago (a bike needs a service roughly every 6 months) |
| **Channel** | SMS, with the workshop "service reminders and offers" consent |
| **Size** | 20 people, of whom 1 is in the control group → **19 to contact** |
| **Action** | SMS on the person's usual workshop weekday: *"Your bike is due its 6-month service. Book a slot this week."* |
| **Why it is worth it** | It is the easiest revenue in the business: the person already trusts the workshop, and the reminder fills quiet weeks. |

## Segment 2 · Ride regulars who never bought (prospect conversion)

| | |
|---|---|
| **Data condition** | Lifecycle = prospect (never paid), joined at least one group ride, email consent |
| **Channel** | Email |
| **Size** | 58 people |
| **Action** | 3-email sequence (the shop's story → workshop basics → first-service voucher, 10%). |
| **Why a discount here and nowhere else** | This is the only audience with no purchase history to protect. Our best customers (top decile) get early access instead, which costs nothing and protects margin. |

Also saved and working: *Quiet for 9 months (reactivation)*, *Top 10% by value (early access)*, *Workshop-only, no email (identity capture)*, *Re-permission (consent older than 2 years)*.

## Journey trigger · "Service due" reminder

| | |
|---|---|
| **Event that starts it** | Every morning, a person enters when **165 days** have passed since their last `workshop_service` interaction. |
| **Who enters** | Live contact · SMS consent = yes on the latest statement · mobile number on file · has at least one workshop service |
| **Who is excluded** | Anyone with a workshop visit after the trigger date (they already came) · anyone whose latest SMS statement is "no" · anyone contacted by another journey in the last 14 days · the control group |
| **Control group** | Fixed 10% hold-out: `contact_id % 10 = 0`. It is fixed, so the same people are held out every time and the comparison is clean. Held-out people get nothing. |
| **Messages and stop** | Day 0: reminder SMS. Day 10: one follow-up if no booking. Then stop. No third message. |
| **How we know it worked** | **Workshop service within 45 days of entry, treated vs control.** For example, 30% booking against 18% in control means the journey created 12 extra services per 100 people. Secondary: revenue per person entered. Guard-rail: SMS opt-out rate. |
| **In the CRM** | The segment *Service due — workshop reminder* is the daily audience (150–240 days, so late reminders are still caught), with "Hold out the 10% control group" switched on. The export contains only the treated people. |

## What the export contains, and why not more

`contact_id, first_name, channel, address`. That is enough to send and personalise the greeting, and to match results back to the CRM by id. Surname, postcode, spend, history and consent dates are **left out**: the SMS/email tool does not need them, and every extra column is extra exposure if the file leaks. The exported row count equals the count on screen, because both run the same rule at the same moment.
