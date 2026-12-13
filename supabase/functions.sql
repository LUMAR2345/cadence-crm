-- =====================================================================
-- Merges, undo, and id resolution. One implementation, used by both the
-- resolution script (pass 3) and the review screen (pass 4 decisions).
-- =====================================================================

-- Follow merged_into until a live contact: any old id still resolves.
create or replace function resolve_contact_id(p_id bigint) returns bigint
language sql stable as $$
  with recursive chain(id, nxt, depth) as (
    select contact_id, merged_into, 0 from contact where contact_id = p_id
    union all
    select c.contact_id, c.merged_into, chain.depth + 1
    from contact c join chain on c.contact_id = chain.nxt
    where chain.depth < 50
  )
  select id from chain where nxt is null limit 1
$$;

-- Merge p_merged INTO p_survivor. The loser keeps its row and its id, pointing at the survivor.
-- Everything that moves is written to merge_log so the merge can be undone exactly.
create or replace function merge_contacts(p_survivor bigint, p_merged bigint, p_rule text, p_flagged boolean default false)
returns bigint language plpgsql as $$
declare
  s contact%rowtype;
  m contact%rowtype;
  v_links bigint[];
  v_moved jsonb := '{}'::jsonb;
  v_id bigint;
begin
  if p_survivor = p_merged then raise exception 'cannot merge a contact into itself'; end if;
  select * into s from contact where contact_id = p_survivor for update;
  select * into m from contact where contact_id = p_merged for update;
  if s.contact_id is null or m.contact_id is null then raise exception 'contact not found'; end if;
  if s.merged_into is not null or m.merged_into is not null then raise exception 'both contacts must be live'; end if;

  select coalesce(array_agg(link_id order by link_id), '{}') into v_links
  from contact_source_link where contact_id = p_merged;

  update contact_source_link set contact_id = p_survivor where contact_id = p_merged;
  update interaction         set contact_id = p_survivor where contact_id = p_merged;
  update consent_event       set contact_id = p_survivor where contact_id = p_merged;

  -- Fill gaps on the survivor only (never overwrite), and remember what was filled.
  if s.email_norm is null and m.email_norm is not null then
    v_moved := v_moved || jsonb_build_object('email_norm', m.email_norm);
    update contact set email_norm = null where contact_id = p_merged;          -- email_norm is unique
    update contact set email_norm = m.email_norm where contact_id = p_survivor;
  end if;
  if s.phone_norm is null and m.phone_norm is not null then
    v_moved := v_moved || jsonb_build_object('phone_norm', m.phone_norm);
    update contact set phone_norm = m.phone_norm where contact_id = p_survivor;
  end if;
  if s.display_name is null and m.display_name is not null then
    v_moved := v_moved || jsonb_build_object('display_name', m.display_name, 'name_norm', m.name_norm);
    update contact set display_name = m.display_name, name_norm = m.name_norm where contact_id = p_survivor;
  end if;
  if s.postcode is null and m.postcode is not null then
    v_moved := v_moved || jsonb_build_object('postcode', m.postcode, 'city', m.city);
    update contact set postcode = m.postcode, city = m.city where contact_id = p_survivor;
  end if;

  update contact set merged_into = p_survivor, updated_at = now() where contact_id = p_merged;
  update contact set updated_at = now() where contact_id = p_survivor;

  insert into merge_log (survivor_id, merged_id, rule, flagged, moved_link_ids, moved_fields)
  values (p_survivor, p_merged, p_rule, p_flagged, v_links, v_moved)
  returning merge_id into v_id;
  return v_id;
end $$;

-- Undo a merge: move back exactly what moved, revive the dead id, and remember the decision
-- so the next resolution run does not merge the pair again.
create or replace function undo_merge(p_merge_id bigint) returns void
language plpgsql as $$
declare
  l merge_log%rowtype;
begin
  select * into l from merge_log where merge_id = p_merge_id for update;
  if l.merge_id is null then raise exception 'merge not found'; end if;
  if l.status <> 'active' then raise exception 'merge already undone'; end if;
  if (select merged_into from contact where contact_id = l.survivor_id) is not null then
    raise exception 'the survivor was merged again later; undo that merge first';
  end if;

  update contact_source_link set contact_id = l.merged_id where link_id = any(l.moved_link_ids);
  update interaction         set contact_id = l.merged_id where link_id = any(l.moved_link_ids);
  update consent_event       set contact_id = l.merged_id where link_id = any(l.moved_link_ids);

  if l.moved_fields ? 'email_norm' then
    update contact set email_norm = null where contact_id = l.survivor_id;
    update contact set email_norm = l.moved_fields->>'email_norm' where contact_id = l.merged_id;
  end if;
  if l.moved_fields ? 'phone_norm'   then update contact set phone_norm = null where contact_id = l.survivor_id; end if;
  if l.moved_fields ? 'display_name' then update contact set display_name = null, name_norm = null where contact_id = l.survivor_id; end if;
  if l.moved_fields ? 'postcode'     then update contact set postcode = null, city = null where contact_id = l.survivor_id; end if;

  update contact set merged_into = null, updated_at = now() where contact_id = l.merged_id;
  update merge_log set status = 'undone', undone_at = now() where merge_id = p_merge_id;

  insert into identity_review (contact_a, contact_b, rule, evidence, status, decided_at)
  values (least(l.survivor_id, l.merged_id), greatest(l.survivor_id, l.merged_id), 'undone_merge',
          jsonb_build_object('merge_id', l.merge_id, 'original_rule', l.rule), 'kept_separate', now())
  on conflict (contact_a, contact_b) do update set status = 'kept_separate', decided_at = now();
end $$;
