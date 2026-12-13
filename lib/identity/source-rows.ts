/**
 * Maps a raw row from each source to one common, normalised shape.
 * This is the ONLY place that knows what each source's columns mean.
 */
import { normaliseEmail, normalisePhone, normaliseName, displayName, parseDate, parseAmount, parseConsent, normalisePostcode, looksLikePhone } from "./normalise";

export type SourceName = "webshop" | "workshop" | "rides";

export type NormalisedRow = {
  source: SourceName;
  rowNo: number;
  recordId: string;
  rawKey: string; // all raw values joined: identical => exact duplicate line
  emailNorm: string | null;
  phoneNorm: string | null;
  nameNorm: string | null;
  display: string | null;
  postcode: string | null;
  city: string | null;
  occurredAt: Date | null;
  interaction: { type: "web_order" | "workshop_service" | "ride_signup"; channel: string; amount: number | null; product: string | null; category: string | null };
  consent: { channel: "email" | "sms"; granted: boolean; at: Date; wording: string } | null;
  issues: string[]; // what normalisation refused, per field
};

type Raw = Record<string, string | null>;
const v = (r: Raw, k: string) => (r[k] ?? "") as string;

function issuesFor(field: string, raw: string, norm: unknown, out: string[]) {
  if (raw.trim() === "") out.push(`${field}_missing`);
  else if (norm == null) out.push(`${field}_unusable`);
}

export function fromWebshop(r: Raw): NormalisedRow {
  const issues: string[] = [];
  const emailNorm = normaliseEmail(v(r, "customer_email"));
  const phoneNorm = normalisePhone(v(r, "phone"));
  const occurredAt = parseDate(v(r, "ordered_at"));
  const amount = parseAmount(v(r, "amount_eur"));
  const consent = parseConsent(v(r, "accepts_marketing"));
  issuesFor("email", v(r, "customer_email"), emailNorm, issues);
  issuesFor("phone", v(r, "phone"), phoneNorm, issues);
  issuesFor("date", v(r, "ordered_at"), occurredAt, issues);
  issuesFor("amount", v(r, "amount_eur"), amount, issues);
  if (looksLikePhone(v(r, "customer_name"))) issues.push("phone_in_name_field");
  return {
    source: "webshop", rowNo: Number(r.row_no), recordId: v(r, "order_id"),
    rawKey: ["order_id", "customer_name", "customer_email", "phone", "postcode", "city", "ordered_at", "product", "category", "amount_eur", "accepts_marketing"].map((k) => v(r, k)).join("\u0001"),
    emailNorm, phoneNorm, nameNorm: normaliseName(v(r, "customer_name")), display: displayName(v(r, "customer_name")),
    postcode: normalisePostcode(v(r, "postcode")), city: v(r, "city").trim() || null,
    occurredAt,
    interaction: { type: "web_order", channel: "online", amount, product: v(r, "product") || null, category: v(r, "category") || null },
    consent: consent != null && occurredAt ? { channel: "email", granted: consent, at: occurredAt, wording: "Webshop checkout box: 'Send me news and offers by email'" } : null,
    issues,
  };
}

export function fromWorkshop(r: Raw): NormalisedRow {
  const issues: string[] = [];
  const phoneNorm = normalisePhone(v(r, "phone"));
  const occurredAt = parseDate(v(r, "checked_in"));
  const amount = parseAmount(v(r, "amount_eur"));
  const consent = parseConsent(v(r, "sms_reminders"));
  issues.push("email_missing"); // this system has no email column at all
  issuesFor("phone", v(r, "phone"), phoneNorm, issues);
  issuesFor("date", v(r, "checked_in"), occurredAt, issues);
  issuesFor("amount", v(r, "amount_eur"), amount, issues);
  if (looksLikePhone(v(r, "customer_name"))) issues.push("phone_in_name_field");
  return {
    source: "workshop", rowNo: Number(r.row_no), recordId: v(r, "ticket_id"),
    rawKey: ["ticket_id", "customer_name", "phone", "postcode", "bike_model", "service_type", "checked_in", "amount_eur", "sms_reminders"].map((k) => v(r, k)).join("\u0001"),
    emailNorm: null, phoneNorm, nameNorm: normaliseName(v(r, "customer_name")), display: displayName(v(r, "customer_name")),
    postcode: normalisePostcode(v(r, "postcode")), city: null,
    occurredAt,
    interaction: { type: "workshop_service", channel: "in_store", amount, product: v(r, "service_type") || null, category: v(r, "bike_model") || null },
    consent: consent != null && occurredAt ? { channel: "sms", granted: consent, at: occurredAt, wording: "Workshop ticket box: 'Text me service reminders and workshop offers'" } : null,
    issues,
  };
}

export function fromRides(r: Raw): NormalisedRow {
  const issues: string[] = [];
  const emailNorm = normaliseEmail(v(r, "email"));
  const phoneNorm = normalisePhone(v(r, "mobile"));
  const occurredAt = parseDate(v(r, "ride_date"));
  const consentAt = parseDate(v(r, "opt_in_at"));
  const consent = parseConsent(v(r, "marketing_opt_in"));
  issuesFor("email", v(r, "email"), emailNorm, issues);
  issuesFor("phone", v(r, "mobile"), phoneNorm, issues);
  issuesFor("date", v(r, "ride_date"), occurredAt, issues);
  if (looksLikePhone(v(r, "full_name"))) issues.push("phone_in_name_field");
  return {
    source: "rides", rowNo: Number(r.row_no), recordId: v(r, "signup_id"),
    rawKey: ["signup_id", "full_name", "email", "mobile", "ride_name", "ride_level", "ride_date", "fee_eur", "marketing_opt_in", "opt_in_at"].map((k) => v(r, k)).join("\u0001"),
    emailNorm, phoneNorm, nameNorm: normaliseName(v(r, "full_name")), display: displayName(v(r, "full_name")),
    postcode: null, city: null,
    occurredAt,
    interaction: { type: "ride_signup", channel: "event", amount: parseAmount(v(r, "fee_eur")), product: v(r, "ride_name") || null, category: v(r, "ride_level") || null },
    consent: consent != null && consentAt ? { channel: "email", granted: consent, at: consentAt, wording: "Group-ride signup: 'Keep me posted about rides, events and offers'" } : null,
    issues,
  };
}
