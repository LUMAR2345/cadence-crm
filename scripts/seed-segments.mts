/**
 * Saves the activation plan's segments as RULES (JSON criteria), not as lists.
 * Safe to re-run: segments are matched by name and their rule is updated.
 */
import { connect } from "./db.mts";

const sql = connect();
const SEGMENTS = [
  {
    name: "Service due — workshop reminder",
    description: "Replenishment / replacement cycle. A bike needs a service roughly every 6 months. Last workshop visit 150–240 days ago. This is also the JOURNEY TRIGGER (see Activation plan).",
    activation: "SMS reminder on the person's usual weekday: 'Your bike is due its 6-month service — book this week'. Control group held out.",
    criteria: { channel: "sms", service_min_days: 150, service_max_days: 240, exclude_holdout: true },
  },
  {
    name: "Ride regulars who never bought",
    description: "Prospect conversion. They come to our free group rides and said yes to email, but have never paid for anything.",
    activation: "3-email conversion sequence. The ONLY audience where a first-purchase discount (10% workshop voucher) is justified.",
    criteria: { channel: "email", lifecycle: ["prospect"], rides_min: 1 },
  },
  {
    name: "Quiet for 9 months — reactivation",
    description: "Paying customers with email consent and no purchase or service in 9 to 24 months.",
    activation: "Two emails max ('Spring check-up?'), then stop and suppress anyone who ignored both for 6 months.",
    criteria: { channel: "email", lifecycle: ["customer", "repeat", "lapsed"], purchase_min_days: 270, purchase_max_days: 730 },
  },
  {
    name: "Top 10% by value — early access",
    description: "Top decile by total spend. No discount: early access to the spring bike launch and priority workshop slots.",
    activation: "Personal email with a priority booking link. Costs nothing, protects margin.",
    criteria: { channel: "email", value_decile_min: 10 },
  },
  {
    name: "Workshop-only, no email — identity capture",
    description: "Known only from workshop tickets: we can text them (they said yes to SMS) but we have no email.",
    activation: "SMS offering a free chain check in exchange for an email + newsletter opt-in.",
    criteria: { channel: "sms", has_source: ["workshop"], lacks_source: ["webshop", "rides"], has_email: false },
  },
  {
    name: "Re-permission — consent older than 2 years",
    description: "Email consent captured more than 730 days ago and never confirmed since.",
    activation: "One re-permission email. No answer = consent expires; they drop out of every email audience automatically.",
    criteria: { channel: "email", consent_older_than_days: 730 },
  },
];

for (const s of SEGMENTS) {
  const [existing] = await sql`select segment_id from segment where name = ${s.name}`;
  if (existing) {
    await sql`update segment set description = ${s.description}, activation = ${s.activation}, criteria = ${sql.json(s.criteria)}, is_system = true, updated_at = now() where segment_id = ${existing.segment_id}`;
  } else {
    await sql`insert into segment (name, description, activation, criteria, is_system) values (${s.name}, ${s.description}, ${s.activation}, ${sql.json(s.criteria)}, true)`;
  }
}
console.log(`${SEGMENTS.length} segments saved as rules`);
await sql.end();
