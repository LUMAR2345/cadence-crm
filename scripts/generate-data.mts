/**
 * Synthetic data generator for Cadence Bike Works (a FICTIONAL bike shop + workshop in Madrid).
 *
 * Every name, email and phone number here is invented by a seeded random generator.
 * Emails use reserved example domains (example.com/.net/.org). Nothing comes from a real company.
 *
 * Output:
 *   data/webshop_orders.csv      source 1: online shop export (carries email, sometimes phone)
 *   data/workshop_tickets.csv    source 2: workshop till / repair tickets (NO email at all)
 *   data/ride_signups.csv        source 3: weekend group-ride signup form (email + mobile, consent)
 *   data/answer_key/ground_truth.csv   which invented person each row really belongs to
 *   data/answer_key/defects.json       exactly which defects were injected, and how many
 *
 * Deterministic: same seed, same files. Run: npm run data:generate
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SEED = 20261213;
const TODAY = new Date("2026-12-10T12:00:00Z"); // data ends here
const OUT = join(process.cwd(), "data");

// ---------- seeded RNG ----------
function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
const chance = (p: number) => rnd() < p;
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- vocabularies ----------
const FIRST = ["María", "Lucía", "Paula", "Sofía", "Martina", "Elena", "Carmen", "Laura", "Ana", "Irene", "Nuria", "Marta", "Inés", "Julia", "Noelia", "Begoña", "Rocío", "Ainhoa", "Pilar", "Clara",
  "Javier", "Daniel", "Pablo", "Álvaro", "Sergio", "Adrián", "Diego", "Jorge", "Iván", "Rubén", "Óscar", "Raúl", "Andrés", "Íñigo", "Hugo", "Mario", "Tomás", "Víctor", "Gonzalo", "Jesús"];
const LAST = ["García", "Fernández", "González", "Rodríguez", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Martín", "Jiménez", "Ruiz", "Hernández", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero",
  "Alonso", "Gutiérrez", "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Ramírez", "Serrano", "Blanco", "Molina", "Morales", "Suárez", "Ortega", "Delgado", "Castro", "Ortiz", "Rubio", "Marín", "Sanz", "Núñez"];
const DOMAINS = ["example.com", "example.net", "example.org"];
const POSTCODES: Record<string, string> = {
  "28001": "Madrid", "28004": "Madrid", "28007": "Madrid", "28009": "Madrid", "28012": "Madrid", "28014": "Madrid", "28015": "Madrid", "28020": "Madrid",
  "28028": "Madrid", "28045": "Madrid", "28220": "Majadahonda", "28230": "Las Rozas", "28100": "Alcobendas", "28400": "Collado Villalba", "28850": "Torrejón de Ardoz",
};
const PCS = Object.keys(POSTCODES);
const PRODUCTS: { name: string; category: string; min: number; max: number }[] = [
  { name: "Gravel bike Aurora GX", category: "bikes", min: 1290, max: 1890 },
  { name: "Road bike Tempo SL", category: "bikes", min: 1590, max: 2490 },
  { name: "E-bike Ciudad 500", category: "bikes", min: 1990, max: 2690 },
  { name: "Chain 11s", category: "components", min: 29, max: 49 },
  { name: "Tyre 700x32 tubeless", category: "components", min: 39, max: 59 },
  { name: "Brake pads (pair)", category: "components", min: 14, max: 24 },
  { name: "Cassette 11-34", category: "components", min: 59, max: 99 },
  { name: "Bib shorts", category: "apparel", min: 69, max: 129 },
  { name: "Rain jacket", category: "apparel", min: 89, max: 159 },
  { name: "Gloves", category: "apparel", min: 19, max: 39 },
  { name: "Energy gels (box of 12)", category: "nutrition", min: 18, max: 26 },
  { name: "Hydration mix", category: "nutrition", min: 14, max: 22 },
  { name: "Front + rear light set", category: "accessories", min: 39, max: 79 },
  { name: "Helmet Vento", category: "accessories", min: 79, max: 149 },
  { name: "Bottle cage", category: "accessories", min: 9, max: 19 },
];
const SERVICES = [
  { name: "Basic tune-up", min: 39, max: 49 },
  { name: "Full service", min: 89, max: 119 },
  { name: "Puncture repair", min: 12, max: 18 },
  { name: "Brake bleed", min: 35, max: 45 },
  { name: "Bike fitting", min: 90, max: 140 },
  { name: "Drivetrain replacement (labour)", min: 30, max: 45 },
];
const BIKES = ["Aurora GX", "Tempo SL", "Ciudad 500", "Hybrid commuter", "Old steel road bike", "Folding bike", "MTB hardtail", "Kids bike 24\""];
const RIDES = [
  { name: "Saturday social ride (Casa de Campo)", level: "easy", fee: 0 },
  { name: "Sunday gravel loop (El Pardo)", level: "medium", fee: 0 },
  { name: "Sierra climb day (Navacerrada)", level: "hard", fee: 15 },
  { name: "Women's ride", level: "easy", fee: 0 },
  { name: "Maintenance basics workshop", level: "easy", fee: 25 },
];

// ---------- people (ground truth) ----------
type Person = {
  key: string;
  first: string;
  last: string;
  email: string | null;
  altEmail: string | null; // defect: second email, same phone
  phone: string | null; // 9 digits
  landline: string | null; // defect: different phone in workshop (pass 4 territory)
  postcode: string;
  sources: Set<"webshop" | "workshop" | "rides">;
  sharedPhoneWith?: string; // household defect
};
const persons: Person[] = [];
const usedEmails = new Set<string>();
const usedPhones = new Set<string>();

function stripAccents(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}
function makeEmail(first: string, last: string): string {
  for (;;) {
    const base = stripAccents(`${first}.${last}`).toLowerCase().replace(/[^a-z.]/g, "");
    const variant = pick([base, `${base}${int(1, 99)}`, `${stripAccents(first[0]).toLowerCase()}${stripAccents(last).toLowerCase()}${int(70, 99)}`]);
    const e = `${variant}@${pick(DOMAINS)}`;
    if (!usedEmails.has(e)) { usedEmails.add(e); return e; }
  }
}
function makeMobile(): string {
  for (;;) {
    const p = `${pick(["6", "6", "6", "7"])}${String(int(0, 99999999)).padStart(8, "0")}`;
    if (!usedPhones.has(p)) { usedPhones.add(p); return p; }
  }
}
function makeLandline(): string {
  for (;;) {
    const p = `91${String(int(0, 9999999)).padStart(7, "0")}`;
    if (!usedPhones.has(p)) { usedPhones.add(p); return p; }
  }
}

// Source membership mix (500 people, 120 in more than one source)
const MIX: [number, ("webshop" | "workshop" | "rides")[]][] = [
  [150, ["webshop"]], [120, ["workshop"]], [110, ["rides"]],
  [45, ["webshop", "workshop"]], [35, ["webshop", "rides"]], [25, ["workshop", "rides"]], [15, ["webshop", "workshop", "rides"]],
];
let pk = 0;
for (const [n, srcs] of MIX) {
  for (let i = 0; i < n; i++) {
    pk++;
    const first = pick(FIRST);
    const last = `${pick(LAST)} ${pick(LAST)}`;
    const onlyWorkshop = srcs.length === 1 && srcs[0] === "workshop";
    persons.push({
      key: `P${String(pk).padStart(4, "0")}`,
      first, last,
      email: onlyWorkshop && chance(0.6) ? null : makeEmail(first, last.split(" ")[0]),
      altEmail: null,
      phone: chance(0.94) ? makeMobile() : null,
      landline: null,
      postcode: pick(PCS),
      sources: new Set(srcs),
    });
  }
}

const defects: Record<string, { count: number; note: string; people?: string[] }> = {};
const note = (k: string, count: number, text: string, people?: string[]) => { defects[k] = { count, note: text, people }; };

// Defect: 12 people used two different emails with the same mobile (true same person -> pass 3 should merge)
const multi = shuffle(persons.filter((p) => p.sources.size >= 1 && p.email && p.phone && (p.sources.has("webshop") || p.sources.has("rides")))).slice(0, 12);
for (const p of multi) {
  p.altEmail = makeEmail(p.first, p.last.split(" ")[1]);
  // make sure both emails can appear with the phone: add rides if they only have webshop, or webshop if only rides
  if (!p.sources.has("webshop")) p.sources.add("webshop");
  if (!p.sources.has("rides")) p.sources.add("rides");
}
note("two_emails_same_phone", multi.length, "Same real person, two different emails, same mobile. Correct outcome: merged in pass 3 (flagged).", multi.map((p) => p.key));

// Defect: 3 households -> two DIFFERENT people share one family mobile, each with their own email (pass 3 false-merge trap)
const hh = shuffle(persons.filter((p) => p.email && p.phone && !p.altEmail && p.sources.has("rides"))).slice(0, 6);
const householdPairs: string[] = [];
for (let i = 0; i < 6; i += 2) {
  const a = hh[i], b = hh[i + 1];
  b.phone = a.phone;
  b.last = a.last; // same family surname
  b.postcode = a.postcode;
  b.sharedPhoneWith = a.key;
  householdPairs.push(`${a.key}+${b.key}`);
}
note("household_shared_phone", 3, "Two different people (same family) share one mobile and have different emails. Pass 3 WILL merge them; correct outcome is to undo the merge on review.", householdPairs);

// Defect: 4 namesake pairs -> different people, same name, same postcode, nothing else in common (pass 4 should queue; correct = keep separate)
const ns = shuffle(persons.filter((p) => !p.sharedPhoneWith && !p.altEmail && p.email && p.sources.has("webshop") && p.sources.size === 1)).slice(0, 4);
const namesakes: Person[] = [];
for (const a of ns) {
  pk++;
  const twin: Person = {
    key: `P${String(pk).padStart(4, "0")}`, first: a.first, last: a.last, email: makeEmail(a.first, a.last.split(" ")[1]), altEmail: null,
    phone: makeMobile(), landline: null, postcode: a.postcode, sources: new Set(["workshop"]),
  };
  persons.push(twin);
  namesakes.push(twin);
}
note("namesakes_same_postcode", 4, "Two different people with the same full name and postcode. Pass 4 queues them; correct outcome: keep separate.", ns.map((a, i) => `${a.key}+${namesakes[i].key}`));

// Defect: 4 people gave a landline at the workshop and a mobile online (same person; only name+postcode links them -> pass 4; correct = merge)
const ll = shuffle(persons.filter((p) => p.sources.has("webshop") && p.sources.has("workshop") && p.email && p.phone && !p.altEmail && !p.sharedPhoneWith)).slice(0, 4);
for (const p of ll) p.landline = makeLandline();
note("landline_at_workshop", ll.length, "Same person: mobile on web orders, landline on workshop tickets, no email at the workshop. Only name + postcode connects them. Pass 4 queues; correct outcome: merge on review.", ll.map((p) => p.key));

// ---------- formatting noise ----------
function messEmail(e: string): string {
  let out = e;
  if (chance(0.25)) out = out.toUpperCase();
  else if (chance(0.2)) out = out[0].toUpperCase() + out.slice(1);
  if (chance(0.12)) out = out + " ";
  if (chance(0.05)) out = " " + out;
  return out;
}
function messPhone(p: string): string {
  const d = p;
  const fmts = [
    () => d,
    () => `+34 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`,
    () => `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7)}`,
    () => `0034${d}`,
    () => `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`,
    () => `(+34) ${d}`,
    () => `+34${d}`,
  ];
  return pick(fmts)();
}
function messName(first: string, last: string): string {
  const full = `${first} ${last}`;
  const r = rnd();
  if (r < 0.15) return full.toUpperCase();
  if (r < 0.27) return stripAccents(full);
  if (r < 0.35) return stripAccents(full).toUpperCase();
  if (r < 0.42) return `${first}  ${last}`; // double space
  if (r < 0.48) return ` ${full} `;
  if (r < 0.55) return `${first} ${last.split(" ")[0]}`; // only first surname
  return full;
}
const pad = (n: number) => String(n).padStart(2, "0");
function randomDate(fromDaysAgo: number, toDaysAgo: number): Date {
  const ms = TODAY.getTime() - int(toDaysAgo, fromDaysAgo) * 86400000 - int(0, 10) * 3600000;
  return new Date(ms);
}
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const isoTime = (d: Date) => `${iso(d)} ${pad(8 + (d.getUTCHours() % 13))}:${pad(d.getUTCMinutes())}`;
const dmy = (d: Date) => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;

// Each person gets an "activity window" so some are lapsed / recent
function activityWindow(): [number, number] {
  const r = rnd();
  if (r < 0.25) return [1300, 420]; // only old activity -> lapsed / stale
  if (r < 0.55) return [900, 30];
  return [400, 1];
}

// ---------- rows ----------
type Row = Record<string, string>;
const web: Row[] = [], wsh: Row[] = [], ride: Row[] = [];
const truth: { source: string; row_no: number; person_key: string }[] = [];
let orderSeq = 100000, ticketSeq = 5000, signupSeq = 1;

const emailCounters = { webNoEmail: 0, ridesNoEmail: 0 };

for (const p of persons) {
  const [from, to] = activityWindow();
  // webshop
  if (p.sources.has("webshop")) {
    const n = p.altEmail ? 2 : pick([1, 1, 1, 2, 2, 3, 4]);
    for (let i = 0; i < n; i++) {
      const d = randomDate(from, to);
      const prod = pick(PRODUCTS);
      const useAlt = p.altEmail && i === 1;
      const email = useAlt ? p.altEmail! : p.email;
      const phoneOnOrder = p.altEmail ? true : chance(0.55);
      web.push({
        order_id: `W-${orderSeq++}`,
        customer_name: messName(p.first, p.last),
        customer_email: email ? messEmail(email) : "",
        phone: phoneOnOrder && p.phone ? messPhone(p.phone) : "",
        postcode: p.postcode,
        city: POSTCODES[p.postcode],
        ordered_at: isoTime(d),
        product: prod.name,
        category: prod.category,
        amount_eur: (int(prod.min * 100, prod.max * 100) / 100).toFixed(2),
        accepts_marketing: pick(["true", "true", "false", "false", "false"]),
        _pk: p.key,
      });
    }
  }
  // workshop (no email column exists in this system)
  if (p.sources.has("workshop")) {
    const n = pick([1, 1, 2, 2, 3, 4]);
    const bike = pick(BIKES);
    for (let i = 0; i < n; i++) {
      const d = randomDate(from, to);
      const s = pick(SERVICES);
      const amount = int(s.min * 100, s.max * 100) / 100;
      wsh.push({
        ticket_id: `T${ticketSeq++}`,
        customer_name: messName(p.first, p.last),
        phone: p.landline ? `${p.landline.slice(0, 2)} ${p.landline.slice(2, 5)} ${p.landline.slice(5)}` : p.phone ? messPhone(p.phone) : "",
        postcode: chance(0.85) || p.landline ? p.postcode : "",
        bike_model: bike,
        service_type: s.name,
        checked_in: dmy(d),
        amount_eur: chance(0.5) ? amount.toFixed(2).replace(".", ",") : amount.toFixed(2), // Spanish decimal comma on half of them
        sms_reminders: pick(["Y", "Y", "Y", "N", ""]),
        _pk: p.key,
      });
    }
  }
  // rides
  if (p.sources.has("rides")) {
    const n = p.altEmail ? 2 : pick([1, 1, 2, 2, 3]);
    const optIn = chance(0.62);
    for (let i = 0; i < n; i++) {
      const d = randomDate(Math.min(from, 1100), to);
      const r = pick(RIDES);
      const email = p.altEmail && i === 0 ? p.email : p.altEmail && i === 1 ? p.altEmail : p.email;
      const optAt = new Date(d.getTime() - int(0, 3) * 86400000);
      ride.push({
        signup_id: `R${String(signupSeq++).padStart(5, "0")}`,
        full_name: messName(p.first, p.last),
        email: email ? messEmail(email) : "",
        mobile: p.phone ? messPhone(p.phone) : "",
        ride_name: r.name,
        ride_level: r.level,
        ride_date: iso(d),
        fee_eur: r.fee.toFixed(2),
        marketing_opt_in: optIn ? "yes" : "no",
        opt_in_at: `${iso(optAt)}T${pad(int(7, 22))}:${pad(int(0, 59))}:00Z`,
        _pk: p.key,
      });
    }
  }
}

// ---------- row-level defects ----------
// 10 web orders with empty email (phone orders), 20 ride signups with empty email
const webNoEmail = shuffle(web.filter((r) => r.customer_email && r.phone)).slice(0, 10);
webNoEmail.forEach((r) => (r.customer_email = ""));
const rideNoEmail = shuffle(ride.filter((r) => r.email && r.mobile)).slice(0, 15);
rideNoEmail.forEach((r) => (r.email = ""));
note("empty_email_rows", webNoEmail.length + rideNoEmail.length, `${webNoEmail.length} web orders + ${rideNoEmail.length} ride signups with the email left blank (phone still present).`);

// 6 unusable emails
const badEmail = shuffle(ride.filter((r) => r.email)).slice(0, 6);
const badVals = ["n/a", "no tiene", "-", "maria@", "javi.gomez@example", "sin email"];
badEmail.forEach((r, i) => (r.email = badVals[i]));
note("unusable_email_values", badEmail.length, "Email field holds text that is not an email (n/a, no tiene, missing domain...). Normaliser must return null, not guess.");

// 8 workshop rows with the phone typed into the name field
const phoneInName = shuffle(wsh.filter((r) => r.phone && !r.phone.startsWith("91"))).slice(0, 8);
phoneInName.forEach((r) => { r.customer_name = r.phone; r.phone = ""; });
note("phone_typed_in_name_field", phoneInName.length, "Workshop tickets where the phone was typed into the name field and the phone field left empty.");

// 4 impossible dates
const badDates = shuffle(wsh.slice()).slice(0, 4);
const badDateVals = ["31/02/2025", "00/05/2024", "15/13/2025", "2025"];
badDates.forEach((r, i) => (r.checked_in = badDateVals[i]));
note("unparseable_dates", badDates.length, "Workshop dates that do not exist. Normaliser returns null; no interaction is created for them.");

// Sort chronologically-ish like real exports
web.sort((a, b) => a.ordered_at.localeCompare(b.ordered_at));
wsh.sort((a, b) => Number(a.ticket_id.slice(1)) - Number(b.ticket_id.slice(1)));
ride.sort((a, b) => a.ride_date.localeCompare(b.ride_date));

// 15 exact duplicate lines in the web export (export glitch)
const dupSrc = shuffle(web.slice()).slice(0, 15);
for (const r of dupSrc) {
  const idx = web.indexOf(r);
  web.splice(idx + 1, 0, { ...r });
}
note("exact_duplicate_rows", 15, "Webshop export lines repeated verbatim (same order_id). Must not create a second purchase.");

note("date_formats", 3, "webshop: 'yyyy-mm-dd HH:MM'; workshop: 'dd/mm/yyyy'; rides: 'yyyy-mm-dd' (+ opt_in_at ISO timestamp).");
note("decimal_comma", wsh.filter((r) => r.amount_eur.includes(",")).length, "Workshop amounts written with a Spanish decimal comma.");
note("formatting_noise", 0, "Across all files: mixed-case emails, leading/trailing spaces, names in CAPS, names without accents, double spaces, only first surname, 7 phone formats (+34, 0034, (+34), dashes, spaces).");

// ---------- write ----------
function toCsv(rows: Row[], cols: string[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c] ?? "")).join(","))].join("\n") + "\n";
}
mkdirSync(join(OUT, "answer_key"), { recursive: true });
const WEB_COLS = ["order_id", "customer_name", "customer_email", "phone", "postcode", "city", "ordered_at", "product", "category", "amount_eur", "accepts_marketing"];
const WSH_COLS = ["ticket_id", "customer_name", "phone", "postcode", "bike_model", "service_type", "checked_in", "amount_eur", "sms_reminders"];
const RIDE_COLS = ["signup_id", "full_name", "email", "mobile", "ride_name", "ride_level", "ride_date", "fee_eur", "marketing_opt_in", "opt_in_at"];
writeFileSync(join(OUT, "webshop_orders.csv"), toCsv(web, WEB_COLS));
writeFileSync(join(OUT, "workshop_tickets.csv"), toCsv(wsh, WSH_COLS));
writeFileSync(join(OUT, "ride_signups.csv"), toCsv(ride, RIDE_COLS));
web.forEach((r, i) => truth.push({ source: "webshop", row_no: i + 1, person_key: r._pk }));
wsh.forEach((r, i) => truth.push({ source: "workshop", row_no: i + 1, person_key: r._pk }));
ride.forEach((r, i) => truth.push({ source: "rides", row_no: i + 1, person_key: r._pk }));
writeFileSync(join(OUT, "answer_key", "ground_truth.csv"), "source,row_no,person_key\n" + truth.map((t) => `${t.source},${t.row_no},${t.person_key}`).join("\n") + "\n");

const peopleInData = new Set(truth.map((t) => t.person_key));
const multiSource = [...peopleInData].filter((k) => new Set(truth.filter((t) => t.person_key === k).map((t) => t.source)).size > 1).length;
const summary = {
  generated_with_seed: SEED,
  data_ends_on: iso(TODAY),
  rows: { webshop: web.length, workshop: wsh.length, rides: ride.length, total: web.length + wsh.length + ride.length },
  true_people: peopleInData.size,
  people_in_more_than_one_source: multiSource,
  defects,
};
writeFileSync(join(OUT, "answer_key", "defects.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ rows: summary.rows, true_people: summary.true_people, multi_source: multiSource }, null, 2));
