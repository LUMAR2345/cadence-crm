# 3-minute video script (practise once; explain the identity rule with the code CLOSED)

**0:00–0:20 · Business and problem** (Overview page)
"Cadence Bike Works is a bike shop and workshop in Madrid. Customers reach it three ways: the webshop knows them by email, the workshop till by name and phone with no email field at all, and the group-ride form by email and mobile. So the shop had 1,295 records and thought that was 1,295 customers. It's actually about 540 people, and it couldn't remind anyone their service was due."

**0:20–1:10 · One person, three sources** (Contacts → open a contact with webshop + workshop + rides, e.g. search one in the *Service due* segment)
"This is CRM id #___. Here are the source records that resolved into her: two web orders matched on email, two workshop tickets with no email that matched on her phone, and a ride signup. Look at the raw values: her email in capitals with a trailing space, her phone written three different ways. The raw data is never cleaned in place; we clean it on the way into the golden record. On the right, her timeline across all three systems and her consent per channel. Everything in the 'derived' box is computed: spend, last service, next service due."

**1:10–2:10 · The identity rule, from memory**
"My CRM mints its own id. Email and phone are only matching keys, because people change them, share them and have several. Strongest evidence first:
1. same email, attach;
2. no email, but the same phone as exactly one person, attach;
3. two people with the same phone but different emails: merge, flag it, and keep it undoable, because a shared phone is sometimes a family number. It happened twice in my data, and I can undo it here (Identity page, Undo);
4. same first name, first surname and postcode, nothing else in common: I **never** merge that automatically. Checked against the answer key, it was right 34 times out of 43, so it would have fused 9 pairs of different people. It goes to this review queue;
5. no email and no phone: the record stays its own contact and I count it, 24 of them.
Every decision is written to the link table with the pass that made it, so I can always answer 'why are these the same person?' And when an id loses a merge, it still points at the survivor. If I open the old number, it still works."

**2:10–2:50 · One quality number and what to do** (Data quality page)
"42% of people can't be reached on any channel, and the workshop's 100% missing email is the reason. Recommendation: add an email field and a consent box to the workshop ticket. It's one change, and it fixes the biggest identity gap and the biggest reachability gap at once."

**2:50–3:00 · Close** (Segments)
"Segments are saved as rules, not lists: this one re-ran just now, consent is enforced in the database, and the export has only the four fields a campaign needs."
