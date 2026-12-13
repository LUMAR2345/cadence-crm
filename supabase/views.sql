-- =====================================================================
-- Derived attributes, consent, audiences, data quality.
-- Nothing here is typed in by hand: every column is computed from interaction,
-- consent_event and contact_source_link. Re-running shows today's numbers.
-- =====================================================================

drop view if exists identity_accuracy, data_quality, audience_member, contact_profile, contact_consent_current cascade;

-- Current consent per channel = the most recent statement the person made on that channel.
create view contact_consent_current as
select distinct on (contact_id, channel)
  contact_id, channel, granted, captured_at, source_name, wording
from consent_event
order by contact_id, channel, captured_at desc, consent_id desc;

-- One row per LIVE contact (merged ids are filtered out here, once, for everyone).
create view contact_profile as
with i as (
  select contact_id,
    min(occurred_at)                                                       as first_seen_at,
    max(occurred_at)                                                       as last_seen_at,
    max(occurred_at) filter (where type <> 'ride_signup' and amount_eur > 0) as last_paid_at,
    count(*) filter (where type = 'web_order')                             as orders_count,
    count(*) filter (where type = 'workshop_service')                      as services_count,
    count(*) filter (where type = 'ride_signup')                           as rides_count,
    count(*) filter (where type <> 'ride_signup' and amount_eur > 0)       as paid_count,
    coalesce(sum(amount_eur) filter (where type <> 'ride_signup'), 0)      as total_spend_eur,
    coalesce(sum(amount_eur) filter (where type <> 'ride_signup'
             and occurred_at >= now() - interval '12 months'), 0)          as spend_12m_eur,
    count(*) filter (where type <> 'ride_signup' and amount_eur > 0
             and occurred_at >= now() - interval '12 months')              as paid_12m_count,
    max(occurred_at) filter (where type = 'workshop_service')              as last_service_at
  from interaction group by contact_id
),
src as (
  select contact_id,
    bool_or(source_name = 'webshop')  as in_webshop,
    bool_or(source_name = 'workshop') as in_workshop,
    bool_or(source_name = 'rides')    as in_rides,
    count(*)                          as source_rows
  from contact_source_link group by contact_id
),
dow as (  -- preferred weekday from in-person visits (workshop + rides)
  select distinct on (contact_id) contact_id, extract(isodow from occurred_at)::int as preferred_isodow
  from interaction where type in ('workshop_service','ride_signup')
  group by contact_id, extract(isodow from occurred_at)
  order by contact_id, count(*) desc, extract(isodow from occurred_at)
),
cat as (  -- most bought web category
  select distinct on (contact_id) contact_id, category as top_category
  from interaction where type = 'web_order'
  group by contact_id, category
  order by contact_id, count(*) desc, category
),
bike as (
  select distinct on (contact_id) contact_id, category as bike_model
  from interaction where type = 'workshop_service'
  order by contact_id, occurred_at desc
),
base as (
  select
    c.contact_id, c.display_name, c.email_norm, c.phone_norm, c.postcode, c.city, c.created_at,
    coalesce(src.in_webshop, false) as in_webshop,
    coalesce(src.in_workshop, false) as in_workshop,
    coalesce(src.in_rides, false) as in_rides,
    coalesce(src.source_rows, 0) as source_rows,
    i.first_seen_at, i.last_seen_at, i.last_paid_at, i.last_service_at,
    coalesce(i.orders_count, 0)   as orders_count,
    coalesce(i.services_count, 0) as services_count,
    coalesce(i.rides_count, 0)    as rides_count,
    coalesce(i.paid_count, 0)     as paid_count,
    coalesce(i.paid_12m_count, 0) as paid_12m_count,
    coalesce(i.total_spend_eur, 0) as total_spend_eur,
    coalesce(i.spend_12m_eur, 0)  as spend_12m_eur,
    (current_date - i.last_seen_at::date)    as recency_days,
    (current_date - i.last_paid_at::date)    as days_since_purchase,
    (current_date - i.last_service_at::date) as days_since_service,
    (i.last_service_at + interval '180 days')::date as next_service_due,
    dow.preferred_isodow, cat.top_category, bike.bike_model,
    ce.granted  as email_consent, ce.captured_at as email_consent_at,
    cs.granted  as sms_consent,   cs.captured_at as sms_consent_at
  from contact c
  left join i    on i.contact_id = c.contact_id
  left join src  on src.contact_id = c.contact_id
  left join dow  on dow.contact_id = c.contact_id
  left join cat  on cat.contact_id = c.contact_id
  left join bike on bike.contact_id = c.contact_id
  left join contact_consent_current ce on ce.contact_id = c.contact_id and ce.channel = 'email'
  left join contact_consent_current cs on cs.contact_id = c.contact_id and cs.channel = 'sms'
  where c.merged_into is null
)
select base.*,
  -- Lifecycle rule (paid = web order or workshop service with an amount; rides are free/marginal):
  case
    when paid_count = 0 then 'prospect'
    when last_paid_at < now() - interval '365 days' then 'lapsed'
    when paid_count = 1 then 'customer'
    else 'repeat'
  end as lifecycle_stage,
  -- Value decile among paying contacts only (10 = top 10% by total spend)
  case when paid_count > 0
       then ntile(10) over (partition by paid_count > 0 order by total_spend_eur, contact_id) end as value_decile,
  (email_norm is not null and coalesce(email_consent, false))                         as reachable_email,
  (phone_norm ~ '^\+34[67]' and coalesce(sms_consent, false))                        as reachable_sms, -- SMS needs a MOBILE
  (contact_id % 10 = 0)                                                               as in_holdout     -- fixed 10% control group
from base;

-- THE ONLY PLACE AUDIENCES COME FROM.
-- One row per (contact, channel) where the person is reachable AND has said yes on that channel.
-- A contact without consent has no row here, so no filter in the UI can bring them back.
create view audience_member as
select 'email'::text as channel, email_norm as address, p.* from contact_profile p where p.reachable_email
union all
select 'sms'::text   as channel, phone_norm as address, p.* from contact_profile p where p.reachable_sms;

-- The six data-quality numbers. Each has a figure AND its denominator.
create view data_quality as
with live as (select * from contact_profile),
     n as (select count(*)::numeric as contacts from live),
     rows as (select count(*)::numeric as source_rows from contact_source_link)
select 1 as ord, 'Contacts with a usable email' as metric,
       (select count(*) from live where email_norm is not null) as value,
       (select contacts from n) as denominator, 'contacts' as denominator_label,
       'Caps every email audience we will ever build.' as why
union all
select 2, 'Contacts with marketing consent (email or SMS)',
       (select count(*) from live where coalesce(email_consent,false) or coalesce(sms_consent,false)),
       (select contacts from n), 'contacts',
       'The legal ceiling. Without a yes, the contact is not in any audience.'
union all
select 3, 'Duplicate records found and merged',
       (select source_rows from rows) - (select contacts from n),
       (select source_rows from rows), 'source rows',
       'Source rows that turned out to be a person we already had (incl. exact duplicate lines and pass-3 merges).'
union all
select 4, 'Source rows left unresolved (no usable email or phone)',
       (select count(*) from contact_source_link where email_norm is null and phone_norm is null and pass <> 0),
       (select source_rows from rows), 'source rows',
       'These rows became a contact of their own that we can never match or reach.'
union all
select 5, 'Contacts with no interaction in 24 months',
       (select count(*) from live where last_seen_at is null or last_seen_at < now() - interval '24 months'),
       (select contacts from n), 'contacts',
       'The stale base.'
union all
select 6, 'Contacts reachable on no channel',
       (select count(*) from live where not reachable_email and not reachable_sms),
       (select contacts from n), 'contacts',
       'Stored, but not usable for any campaign.';

-- How good is the identity rule? Measured against the synthetic answer key.
create view identity_accuracy as
with j as (
  select l.contact_id, g.person_key
  from contact_source_link l
  join eval_ground_truth g on g.source_name = l.source_name and g.source_row_no = l.source_row_no
)
select
  (select count(distinct person_key) from j) as true_people,
  (select count(*) from contact where merged_into is null) as live_contacts,
  (select count(*) from (select contact_id from j group by contact_id having count(distinct person_key) > 1) x) as contacts_mixing_people,
  (select count(*) from (select person_key from j group by person_key having count(distinct contact_id) > 1) x) as people_split_across_contacts;
