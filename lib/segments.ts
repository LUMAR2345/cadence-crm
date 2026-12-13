/**
 * Segments are RULES, stored as JSON. Opening a segment re-runs the rule, so the count is always today's.
 * Every audience query reads from the view `audience_member`, which only contains people who are
 * reachable AND have consented on that channel. Consent is therefore not a criterion: it cannot be switched off.
 */
import type postgres from "postgres";

export const LIFECYCLES = ["prospect", "customer", "repeat", "lapsed"] as const;
export const SOURCES = ["webshop", "workshop", "rides"] as const;

export type Criteria = {
  channel: "email" | "sms";
  lifecycle?: string[];
  recency_min_days?: number | null; // days since ANY interaction
  recency_max_days?: number | null;
  purchase_min_days?: number | null; // days since last paid purchase/service
  purchase_max_days?: number | null;
  service_min_days?: number | null; // days since last workshop service
  service_max_days?: number | null;
  spend_min_eur?: number | null;
  paid_count_min?: number | null;
  paid_count_max?: number | null;
  rides_min?: number | null;
  value_decile_min?: number | null; // 10 = top 10% by spend
  has_source?: string[]; // appears in ALL of these
  lacks_source?: string[]; // appears in NONE of these
  has_email?: boolean | null; // for identity capture (SMS people we have no email for)
  consent_older_than_days?: number | null; // re-permission
  exclude_holdout?: boolean; // keep the fixed 10% control group out
};

export const EMPTY: Criteria = { channel: "email", lifecycle: [], has_source: [], lacks_source: [], exclude_holdout: false };

const num = (v: unknown): number | null => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
};
const list = (v: unknown, allowed: readonly string[]) => (Array.isArray(v) ? v.filter((x) => allowed.includes(String(x))).map(String) : []);

/** Whitelist every field: nothing from the browser reaches SQL unchecked. */
export function parseCriteria(input: unknown): Criteria {
  const o = (input ?? {}) as Record<string, unknown>;
  return {
    channel: o.channel === "sms" ? "sms" : "email",
    lifecycle: list(o.lifecycle, LIFECYCLES),
    recency_min_days: num(o.recency_min_days), recency_max_days: num(o.recency_max_days),
    purchase_min_days: num(o.purchase_min_days), purchase_max_days: num(o.purchase_max_days),
    service_min_days: num(o.service_min_days), service_max_days: num(o.service_max_days),
    spend_min_eur: num(o.spend_min_eur),
    paid_count_min: num(o.paid_count_min), paid_count_max: num(o.paid_count_max),
    rides_min: num(o.rides_min),
    value_decile_min: num(o.value_decile_min),
    has_source: list(o.has_source, SOURCES), lacks_source: list(o.lacks_source, SOURCES),
    has_email: o.has_email === true || o.has_email === false ? o.has_email : null,
    consent_older_than_days: num(o.consent_older_than_days),
    exclude_holdout: o.exclude_holdout === true,
  };
}

const SRC_COL: Record<string, string> = { webshop: "in_webshop", workshop: "in_workshop", rides: "in_rides" };

/** Builds the WHERE clause. The FROM is always audience_member: consent is enforced underneath. */
export function where(sql: postgres.Sql, c: Criteria) {
  const p: postgres.PendingQuery<postgres.Row[]>[] = [sql`channel = ${c.channel}`];
  if (c.lifecycle?.length) p.push(sql`lifecycle_stage in ${sql(c.lifecycle)}`);
  if (c.recency_min_days != null) p.push(sql`recency_days >= ${c.recency_min_days}`);
  if (c.recency_max_days != null) p.push(sql`recency_days <= ${c.recency_max_days}`);
  if (c.purchase_min_days != null) p.push(sql`days_since_purchase >= ${c.purchase_min_days}`);
  if (c.purchase_max_days != null) p.push(sql`days_since_purchase <= ${c.purchase_max_days}`);
  if (c.service_min_days != null) p.push(sql`days_since_service >= ${c.service_min_days}`);
  if (c.service_max_days != null) p.push(sql`days_since_service <= ${c.service_max_days}`);
  if (c.spend_min_eur != null) p.push(sql`total_spend_eur >= ${c.spend_min_eur}`);
  if (c.paid_count_min != null) p.push(sql`paid_count >= ${c.paid_count_min}`);
  if (c.paid_count_max != null) p.push(sql`paid_count <= ${c.paid_count_max}`);
  if (c.rides_min != null) p.push(sql`rides_count >= ${c.rides_min}`);
  if (c.value_decile_min != null) p.push(sql`value_decile >= ${c.value_decile_min}`);
  for (const s of c.has_source ?? []) p.push(sql`${sql(SRC_COL[s])} = true`);
  for (const s of c.lacks_source ?? []) p.push(sql`${sql(SRC_COL[s])} = false`);
  if (c.has_email === true) p.push(sql`email_norm is not null`);
  if (c.has_email === false) p.push(sql`email_norm is null`);
  if (c.consent_older_than_days != null)
    p.push(sql`(case when channel = 'email' then email_consent_at else sms_consent_at end) < now() - make_interval(days => ${c.consent_older_than_days})`);
  return p.reduce((acc, x) => sql`${acc} and ${x}`);
}

export async function countSegment(sql: postgres.Sql, c: Criteria) {
  const [r] = await sql`
    select count(*)::int as total,
           count(*) filter (where in_holdout)::int as holdout,
           (select count(*)::int from audience_member where channel = ${c.channel}) as channel_base
    from audience_member where ${where(sql, c)}`;
  const audience = c.exclude_holdout ? r.total - r.holdout : r.total;
  return { total: r.total as number, holdout: r.holdout as number, audience, channelBase: r.channel_base as number };
}

/** Plain-English description of a rule, shown next to every segment. */
export function describe(c: Criteria): string[] {
  const out: string[] = [`Reachable by ${c.channel.toUpperCase()} with consent (always enforced)`];
  if (c.lifecycle?.length) out.push(`Lifecycle is ${c.lifecycle.join(" or ")}`);
  const range = (label: string, a?: number | null, b?: number | null) => {
    if (a != null && b != null) out.push(`${label} between ${a} and ${b} days ago`);
    else if (a != null) out.push(`${label} at least ${a} days ago`);
    else if (b != null) out.push(`${label} within the last ${b} days`);
  };
  range("Last interaction", c.recency_min_days, c.recency_max_days);
  range("Last paid purchase or service", c.purchase_min_days, c.purchase_max_days);
  range("Last workshop service", c.service_min_days, c.service_max_days);
  if (c.spend_min_eur != null) out.push(`Total spend ≥ €${c.spend_min_eur}`);
  if (c.paid_count_min != null) out.push(`At least ${c.paid_count_min} paid transactions`);
  if (c.paid_count_max != null) out.push(`At most ${c.paid_count_max} paid transactions`);
  if (c.rides_min != null) out.push(`Joined at least ${c.rides_min} group rides`);
  if (c.value_decile_min != null) out.push(`Value decile ≥ ${c.value_decile_min} (10 = top 10% by spend)`);
  if (c.has_source?.length) out.push(`Seen in: ${c.has_source.join(" and ")}`);
  if (c.lacks_source?.length) out.push(`Never seen in: ${c.lacks_source.join(" or ")}`);
  if (c.has_email === true) out.push("Has an email address");
  if (c.has_email === false) out.push("We have NO email address");
  if (c.consent_older_than_days != null) out.push(`Consent given more than ${c.consent_older_than_days} days ago`);
  if (c.exclude_holdout) out.push("Control group (10%) held out");
  return out;
}
