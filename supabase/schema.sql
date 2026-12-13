-- =====================================================================
-- Cadence Bike Works CRM · schema
-- Safe to run more than once.
--
-- Three kinds of table:
--   1. RAW SOURCES   src_*            exactly as they arrived, every value stored as text
--   2. THE PERSON    contact          one row per human, with an id minted HERE
--   3. WHAT HAPPENED interaction, consent_event
--   + the LINK TABLE contact_source_link: which source row became which person, and by which rule
--   + identity bookkeeping: merge_log (reversible merges), identity_review (pass-4 queue)
--   + segment (saved rules), ingest_run (counts per run), eval_ground_truth (synthetic answer key)
-- =====================================================================

-- ---------- 1. Raw sources (never cleaned in place) ----------
create table if not exists src_webshop_order (
  row_no            int primary key,      -- line number in data/webshop_orders.csv
  order_id          text,                 -- the webshop's own id (NOT unique: the export has duplicates)
  customer_name     text,
  customer_email    text,
  phone             text,
  postcode          text,
  city              text,
  ordered_at        text,                 -- 'yyyy-mm-dd HH:MM'
  product           text,
  category          text,
  amount_eur        text,
  accepts_marketing text,
  loaded_at         timestamptz not null default now()
);

create table if not exists src_workshop_ticket (
  row_no         int primary key,
  ticket_id      text,                    -- the workshop till's own id
  customer_name  text,
  phone          text,                    -- no email column exists in this system
  postcode       text,
  bike_model     text,
  service_type   text,
  checked_in     text,                    -- 'dd/mm/yyyy'
  amount_eur     text,                    -- sometimes with a decimal comma
  sms_reminders  text,                    -- 'Y' / 'N' / blank
  loaded_at      timestamptz not null default now()
);

create table if not exists src_ride_signup (
  row_no           int primary key,
  signup_id        text,
  full_name        text,
  email            text,
  mobile           text,
  ride_name        text,
  ride_level       text,
  ride_date        text,                  -- 'yyyy-mm-dd'
  fee_eur          text,
  marketing_opt_in text,                  -- 'yes' / 'no'
  opt_in_at        text,
  loaded_at        timestamptz not null default now()
);

-- ---------- 2. The person ----------
create table if not exists contact (
  contact_id       bigserial primary key,  -- minted by this CRM, never reused, never changes
  email_norm       text unique,            -- primary email, normalised. A matching key, NOT the primary key
  phone_norm       text,                   -- primary phone, E.164 (+34...)
  display_name     text,
  name_norm        text,                   -- for comparison only
  postcode         text,
  city             text,
  lifecycle_stage  text not null default 'prospect'
                   check (lifecycle_stage in ('prospect','customer','repeat','lapsed')),
  merged_into      bigint references contact(contact_id),  -- set when this id lost a merge; it still resolves
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists contact_phone_idx on contact(phone_norm);
create index if not exists contact_live_idx on contact(contact_id) where merged_into is null;

-- ---------- Link table: the join is a decision, so it is recorded ----------
create table if not exists contact_source_link (
  link_id          bigserial primary key,
  contact_id       bigint not null references contact(contact_id),
  source_name      text not null check (source_name in ('webshop','workshop','rides')),
  source_row_no    int  not null,          -- points at src_*.row_no
  source_record_id text,                   -- the source system's own id, for humans
  pass             int  not null,          -- 1..5 (0 = exact duplicate row)
  match_method     text not null,          -- e.g. email_exact, phone_exact, new_contact, exact_duplicate
  match_score      numeric not null,       -- 1.0 high · 0.8 medium · 0 = started a new contact
  email_norm       text,                   -- the identifiers this row carried, after normalisation
  phone_norm       text,
  resolved_at      timestamptz not null default now(),
  unique (source_name, source_row_no)      -- a source row resolves to at most one contact
);
create index if not exists link_contact_idx on contact_source_link(contact_id);

-- ---------- 3. What happened ----------
create table if not exists interaction (
  interaction_id   bigserial primary key,
  contact_id       bigint not null references contact(contact_id),
  link_id          bigint not null references contact_source_link(link_id),
  occurred_at      timestamptz not null,
  type             text not null check (type in ('web_order','workshop_service','ride_signup')),
  amount_eur       numeric,
  channel          text not null,          -- online / in_store / event
  source_name      text not null,
  source_record_id text not null,
  product          text,                   -- product, service type or ride name
  category         text,                   -- product category, bike model or ride level
  unique (source_name, source_record_id)   -- the 15 duplicated export lines cannot become 30 purchases
);
create index if not exists interaction_contact_idx on interaction(contact_id, occurred_at desc);

create table if not exists consent_event (
  consent_id   bigserial primary key,
  contact_id   bigint not null references contact(contact_id),
  link_id      bigint not null references contact_source_link(link_id),
  channel      text not null check (channel in ('email','sms')),
  granted      boolean not null,
  captured_at  timestamptz not null,
  source_name  text not null,
  wording      text not null,              -- what the person actually agreed to
  unique (link_id, channel)
);
create index if not exists consent_contact_idx on consent_event(contact_id, channel, captured_at desc);

-- ---------- Identity bookkeeping ----------
create table if not exists merge_log (
  merge_id        bigserial primary key,
  survivor_id     bigint not null references contact(contact_id),
  merged_id       bigint not null references contact(contact_id),
  rule            text not null,           -- which pass / who decided
  flagged         boolean not null default false,
  moved_link_ids  bigint[] not null,       -- exactly what moved, so it can move back
  moved_fields    jsonb not null default '{}'::jsonb,
  status          text not null default 'active' check (status in ('active','undone')),
  merged_at       timestamptz not null default now(),
  undone_at       timestamptz
);

create table if not exists identity_review (
  review_id    bigserial primary key,
  contact_a    bigint not null references contact(contact_id),
  contact_b    bigint not null references contact(contact_id),
  rule         text not null,              -- 'pass4_name_postcode' or 'undone_merge'
  evidence     jsonb not null default '{}'::jsonb,
  status       text not null default 'open' check (status in ('open','merged','kept_separate')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  check (contact_a < contact_b),
  unique (contact_a, contact_b)
);

-- ---------- Segments: the rule is saved, never the rows ----------
create table if not exists segment (
  segment_id   bigserial primary key,
  name         text not null,
  description  text,
  criteria     jsonb not null,
  activation   text,                       -- what we would do with this audience
  is_system    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------- Evidence ----------
create table if not exists ingest_run (
  run_id       bigserial primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  stats        jsonb not null default '{}'::jsonb
);

-- Synthetic answer key: which invented person each source row really belongs to.
-- Only possible because the data is synthetic. Used to measure the identity rule, never BY the rule.
create table if not exists eval_ground_truth (
  source_name   text not null,
  source_row_no int  not null,
  person_key    text not null,
  primary key (source_name, source_row_no)
);

-- ---------- Lock the public REST API ----------
-- The app talks to Postgres directly from server code. Enabling RLS with no policies means
-- Supabase's public (anon) API can read nothing, even if the anon key leaked.
alter table src_webshop_order   enable row level security;
alter table src_workshop_ticket enable row level security;
alter table src_ride_signup     enable row level security;
alter table contact             enable row level security;
alter table contact_source_link enable row level security;
alter table interaction         enable row level security;
alter table consent_event       enable row level security;
alter table merge_log           enable row level security;
alter table identity_review     enable row level security;
alter table segment             enable row level security;
alter table ingest_run          enable row level security;
alter table eval_ground_truth   enable row level security;
