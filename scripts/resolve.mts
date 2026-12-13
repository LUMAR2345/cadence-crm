/**
 * IDENTITY RESOLUTION · Cadence Bike Works
 *
 * Reads the raw source tables, normalises every row, and decides which person each row belongs to.
 * Passes run in order, strongest signal first. A row resolved by an earlier pass (or an earlier RUN)
 * is never reconsidered. Every decision writes a contact_source_link row with its pass and method.
 *
 *   Pass 0  Exact duplicate line in the same export      -> same contact as the original, no new interaction
 *   Pass 1  Exact normalised email                       -> HIGH   attach automatically (or start a new contact)
 *   Pass 2  No email, exact normalised phone             -> HIGH   attach automatically (or start a new contact)
 *   Pass 3  Two contacts share a phone, different emails -> MEDIUM merge, FLAGGED for review, undoable
 *   Pass 4  Same first name + first surname + postcode,  -> LOW    never merged: queued for a human
 *           nothing else in common
 *   Pass 5  Nothing usable / still ambiguous             -> its own contact, counted
 *
 * Idempotent: everything runs in one transaction, only unresolved rows are processed, and
 * running it twice creates nothing the second time. Run: npm run db:resolve
 */
import { connect } from "./db.mts";
import { fromWebshop, fromWorkshop, fromRides, type NormalisedRow } from "../lib/identity/source-rows";

const sql = connect();
const k = (source: string, rowNo: number) => `${source}:${rowNo}`;

type C = { contact_id: number; email_norm: string | null; phone_norm: string | null; display_name: string | null; name_norm: string | null; postcode: string | null; city: string | null; isNew: boolean; dirty: boolean };
type PendingLink = { row: NormalisedRow; contactId: number; pass: number; method: string; score: number; withActivity: boolean };

const stats: Record<string, number> = {
  rows_total: 0, rows_already_resolved: 0, rows_processed: 0,
  pass0_exact_duplicates: 0,
  pass1_attached_by_email: 0, pass1_new_contacts: 0,
  pass2_attached_by_phone: 0, pass2_new_contacts: 0,
  pass3_merges: 0, pass3_merges_flagged: 0, pass3_skipped_blocked: 0,
  pass4_queued_new: 0,
  pass5_no_identifier: 0, pass5_ambiguous_phone: 0,
  interactions_created: 0, interactions_skipped_bad_date: 0, consents_created: 0,
};

await sql.begin(async (tx) => {
  await tx`lock table contact, contact_source_link in exclusive mode`;
  const [run] = await tx`insert into ingest_run default values returning run_id`;

  // ---------- 1. read and normalise every raw row ----------
  const all: NormalisedRow[] = [
    ...(await tx`select * from src_webshop_order order by row_no`).map((r) => fromWebshop(r as never)),
    ...(await tx`select * from src_workshop_ticket order by row_no`).map((r) => fromWorkshop(r as never)),
    ...(await tx`select * from src_ride_signup order by row_no`).map((r) => fromRides(r as never)),
  ];
  stats.rows_total = all.length;
  const issues: Record<string, Record<string, number>> = {};
  for (const r of all) for (const i of r.issues) {
    issues[r.source] ??= {};
    issues[r.source][i] = (issues[r.source][i] ?? 0) + 1;
  }

  // ---------- 2. current state ----------
  const contacts = new Map<number, C>();
  const mergedInto = new Map<number, number>();
  for (const c of await tx`select contact_id, email_norm, phone_norm, display_name, name_norm, postcode, city, merged_into from contact`) {
    const id = Number(c.contact_id);
    contacts.set(id, { ...(c as unknown as C), contact_id: id, isNew: false, dirty: false });
    if (c.merged_into != null) mergedInto.set(id, Number(c.merged_into));
  }
  const live = (id: number): number => {
    let cur = id;
    for (let i = 0; i < 50 && mergedInto.has(cur); i++) cur = mergedInto.get(cur)!;
    return cur;
  };
  const emailIdx = new Map<string, number>();
  const phoneIdx = new Map<string, Set<number>>();
  const index = (id: number, email: string | null, phone: string | null) => {
    if (email && !emailIdx.has(email)) emailIdx.set(email, id);
    if (phone) (phoneIdx.get(phone) ?? phoneIdx.set(phone, new Set()).get(phone)!).add(id);
  };
  const liveByPhone = (phone: string) => new Set([...(phoneIdx.get(phone) ?? [])].map(live));

  const rowContact = new Map<string, number>();
  for (const c of contacts.values()) index(c.contact_id, c.email_norm, c.phone_norm);
  for (const l of await tx`select contact_id, source_name, source_row_no, email_norm, phone_norm from contact_source_link`) {
    rowContact.set(k(l.source_name, l.source_row_no), Number(l.contact_id));
    index(Number(l.contact_id), l.email_norm, l.phone_norm);
  }
  const blocked = new Set((await tx`select contact_a, contact_b from identity_review where status = 'kept_separate'`).map((r) => `${r.contact_a}-${r.contact_b}`));

  // ids are minted here, in order of first appearance, so the oldest contact has the lowest id
  let nextContactId = Number((await tx`select coalesce(max(contact_id), 0) as m from contact`)[0].m) + 1;
  let nextLinkId = Number((await tx`select coalesce(max(link_id), 0) as m from contact_source_link`)[0].m) + 1;
  let pending: PendingLink[] = [];

  const isAllCaps = (s: string) => s === s.toUpperCase() && s !== s.toLowerCase();
  function enrich(id: number, r: NormalisedRow) {
    const c = contacts.get(id)!;
    if (!c.phone_norm && r.phoneNorm) { c.phone_norm = r.phoneNorm; c.dirty = true; }
    // keep the most complete spelling: more name parts, not ALL CAPS, with accents
    const score = (s: string) => s.split(" ").length * 4 + (isAllCaps(s) ? 0 : 2) + (/[\u00C0-\u017F]/.test(s) ? 1 : 0);
    if (r.display && (!c.display_name || score(r.display) > score(c.display_name))) {
      c.display_name = r.display; c.name_norm = r.nameNorm; c.dirty = true;
    }
    if (!c.postcode && r.postcode) { c.postcode = r.postcode; c.dirty = true; }
    if (!c.city && r.city) { c.city = r.city; c.dirty = true; }
  }
  function attach(r: NormalisedRow, id: number, pass: number, method: string, score: number, withActivity = true) {
    pending.push({ row: r, contactId: id, pass, method, score, withActivity });
    rowContact.set(k(r.source, r.rowNo), id);
    index(id, r.emailNorm, r.phoneNorm);
    enrich(id, r);
  }
  function mint(r: NormalisedRow, pass: number, method: string) {
    const id = nextContactId++;
    contacts.set(id, { contact_id: id, email_norm: r.emailNorm, phone_norm: r.phoneNorm, display_name: r.display, name_norm: r.nameNorm, postcode: r.postcode, city: r.city ?? null, isNew: true, dirty: false });
    attach(r, id, pass, method, 0);
  }

  async function flush() {
    const fresh = [...contacts.values()].filter((c) => c.isNew);
    const cols = ["contact_id", "email_norm", "phone_norm", "display_name", "name_norm", "postcode", "city"] as const;
    for (let i = 0; i < fresh.length; i += 500) {
      await tx`insert into contact ${tx(fresh.slice(i, i + 500).map((c) => Object.fromEntries(cols.map((x) => [x, c[x]]))), ...cols)}`;
    }
    fresh.forEach((c) => { c.isNew = false; c.dirty = false; });
    for (const c of contacts.values()) if (c.dirty) {
      await tx`update contact set phone_norm = ${c.phone_norm}, display_name = ${c.display_name}, name_norm = ${c.name_norm},
               postcode = ${c.postcode}, city = ${c.city}, updated_at = now() where contact_id = ${c.contact_id}`;
      c.dirty = false;
    }
    const links = pending.map((p) => ({
      link_id: nextLinkId++, contact_id: live(p.contactId), source_name: p.row.source, source_row_no: p.row.rowNo, source_record_id: p.row.recordId,
      pass: p.pass, match_method: p.method, match_score: p.score, email_norm: p.row.emailNorm, phone_norm: p.row.phoneNorm,
    }));
    for (let i = 0; i < links.length; i += 500) await tx`insert into contact_source_link ${tx(links.slice(i, i + 500))}`;

    const acts: Record<string, unknown>[] = [];
    const cons: Record<string, unknown>[] = [];
    pending.forEach((p, i) => {
      if (!p.withActivity) return;
      const r = p.row, linkId = links[i].link_id, cid = links[i].contact_id;
      if (r.occurredAt) {
        acts.push({ contact_id: cid, link_id: linkId, occurred_at: r.occurredAt, type: r.interaction.type, amount_eur: r.interaction.amount, channel: r.interaction.channel,
          source_name: r.source, source_record_id: r.recordId, product: r.interaction.product, category: r.interaction.category });
      } else stats.interactions_skipped_bad_date++;
      if (r.consent) cons.push({ contact_id: cid, link_id: linkId, channel: r.consent.channel, granted: r.consent.granted, captured_at: r.consent.at, source_name: r.source, wording: r.consent.wording });
    });
    for (let i = 0; i < acts.length; i += 500) stats.interactions_created += (await tx`insert into interaction ${tx(acts.slice(i, i + 500))} on conflict (source_name, source_record_id) do nothing returning 1`).length;
    for (let i = 0; i < cons.length; i += 500) stats.consents_created += (await tx`insert into consent_event ${tx(cons.slice(i, i + 500))} on conflict (link_id, channel) do nothing returning 1`).length;
    await tx`select setval('contact_contact_id_seq', greatest((select coalesce(max(contact_id),1) from contact), 1))`;
    await tx`select setval('contact_source_link_link_id_seq', greatest((select coalesce(max(link_id),1) from contact_source_link), 1))`;
    pending = [];
  }

  // ---------- 3. what still needs resolving ----------
  const firstByRaw = new Map<string, NormalisedRow>();
  const dupOf = new Map<string, NormalisedRow>();
  for (const r of all) {
    const rk = `${r.source}\u0002${r.rawKey}`;
    const first = firstByRaw.get(rk);
    if (first) dupOf.set(k(r.source, r.rowNo), first); else firstByRaw.set(rk, r);
  }
  const todo = all.filter((r) => !rowContact.has(k(r.source, r.rowNo)));
  stats.rows_already_resolved = all.length - todo.length;
  stats.rows_processed = todo.length;
  const dups = todo.filter((r) => dupOf.has(k(r.source, r.rowNo)));
  const work = todo
    .filter((r) => !dupOf.has(k(r.source, r.rowNo)))
    .sort((a, b) => (a.occurredAt?.getTime() ?? Infinity) - (b.occurredAt?.getTime() ?? Infinity) || a.source.localeCompare(b.source) || a.rowNo - b.rowNo);

  // ---------- Pass 1: exact email ----------
  for (const r of work.filter((r) => r.emailNorm)) {
    const hit = emailIdx.get(r.emailNorm!);
    if (hit !== undefined) { attach(r, live(hit), 1, "email_exact", 1); stats.pass1_attached_by_email++; }
    else { mint(r, 1, "new_contact"); stats.pass1_new_contacts++; }
  }

  // ---------- Pass 2: no email, exact phone ----------
  const deferred: NormalisedRow[] = [];
  for (const r of work.filter((r) => !r.emailNorm && r.phoneNorm)) {
    const ids = liveByPhone(r.phoneNorm!);
    if (ids.size === 1) { attach(r, [...ids][0], 2, "phone_exact", 1); stats.pass2_attached_by_phone++; }
    else if (ids.size === 0) { mint(r, 2, "new_contact"); stats.pass2_new_contacts++; }
    else deferred.push(r); // the phone belongs to 2+ contacts: wait for pass 3
  }
  await flush();

  // ---------- Pass 3: same phone, different emails -> merge + flag ----------
  const groups = await tx`
    select phone_norm, array_agg(distinct contact_id order by contact_id) as ids
    from (select l.phone_norm, l.contact_id from contact_source_link l
          union select c.phone_norm, c.contact_id from contact c where c.merged_into is null) x
    where phone_norm is not null
    group by phone_norm having count(distinct contact_id) > 1`;
  const emailOf = new Map((await tx`select contact_id, email_norm from contact`).map((c) => [Number(c.contact_id), c.email_norm as string | null]));
  for (const g of groups) {
    const ids = (g.ids as string[]).map(Number);
    for (const other of ids.slice(1)) {
      const s = live(ids[0]), m = live(other);
      if (s === m) continue;
      const [a, b] = s < m ? [s, m] : [m, s];
      if (blocked.has(`${a}-${b}`)) { stats.pass3_skipped_blocked++; continue; }
      const flagged = !!emailOf.get(a) && !!emailOf.get(b) && emailOf.get(a) !== emailOf.get(b);
      await tx`select merge_contacts(${a}, ${b}, ${flagged ? "pass3_phone_diff_email" : "pass3_phone_exact"}, ${flagged})`;
      mergedInto.set(b, a);
      stats.pass3_merges++;
      if (flagged) stats.pass3_merges_flagged++;
    }
  }

  // deferred pass-2 rows: now that pass 3 has merged, is the phone unambiguous?
  for (const r of deferred) {
    const ids = liveByPhone(r.phoneNorm!);
    if (ids.size === 1) { attach(r, [...ids][0], 2, "phone_exact", 1); stats.pass2_attached_by_phone++; }
    else { mint(r, 5, "new_contact_ambiguous_phone"); stats.pass5_ambiguous_phone++; }
  }

  // ---------- Pass 5: nothing to match on ----------
  for (const r of work.filter((r) => !r.emailNorm && !r.phoneNorm)) { mint(r, 5, "new_contact_no_identifier"); stats.pass5_no_identifier++; }

  // ---------- Pass 0: exact duplicate lines follow their original ----------
  for (const r of dups) {
    const orig = dupOf.get(k(r.source, r.rowNo))!;
    attach(r, live(rowContact.get(k(orig.source, orig.rowNo))!), 0, "exact_duplicate", 1, false);
    stats.pass0_exact_duplicates++;
  }
  await flush();

  // ---------- Pass 4: same first name + first surname + postcode, nothing else shared -> REVIEW QUEUE ----------
  const queued = await tx`
    insert into identity_review (contact_a, contact_b, rule, evidence)
    select a.contact_id, b.contact_id, 'pass4_name_postcode',
           jsonb_build_object('name_key', split_part(a.name_norm,' ',1) || ' ' || split_part(a.name_norm,' ',2),
                              'postcode', a.postcode, 'name_a', a.display_name, 'name_b', b.display_name)
    from contact a
    join contact b
      on a.contact_id < b.contact_id
     and a.postcode = b.postcode
     and split_part(a.name_norm,' ',1) = split_part(b.name_norm,' ',1)
     and split_part(a.name_norm,' ',2) = split_part(b.name_norm,' ',2)
    where a.merged_into is null and b.merged_into is null
      and split_part(a.name_norm,' ',2) <> ''
      and not exists (select 1 from contact_source_link la join contact_source_link lb
                        on (la.email_norm = lb.email_norm or la.phone_norm = lb.phone_norm)
                      where la.contact_id = a.contact_id and lb.contact_id = b.contact_id)
    on conflict (contact_a, contact_b) do nothing
    returning review_id`;
  stats.pass4_queued_new = queued.length;

  // ---------- lifecycle stage is derived, then stored on the contact ----------
  await tx`update contact c set lifecycle_stage = p.lifecycle_stage, updated_at = now()
           from contact_profile p where p.contact_id = c.contact_id and c.lifecycle_stage <> p.lifecycle_stage`;

  // ---------- evidence ----------
  const [totals] = await tx`
    select (select count(*) from contact where merged_into is null) as live_contacts,
           (select count(*) from contact where merged_into is not null) as merged_ids,
           (select count(*) from identity_review where status = 'open') as review_open,
           (select count(*) from (select contact_id from contact_source_link group by contact_id having count(*) = 1) x) as contacts_from_single_row`;
  const byPass = await tx`select pass, match_method, count(*)::int as n from contact_source_link group by 1,2 order by 1,2`;
  const result = { ...stats, ...Object.fromEntries(Object.entries(totals).map(([a, b]) => [a, Number(b)])), links_by_pass: byPass, normalisation_issues: issues };
  await tx`update ingest_run set finished_at = now(), stats = ${tx.json(result as never)} where run_id = ${run.run_id}`;
  console.log(JSON.stringify(result, null, 2));
});

await sql.end();
