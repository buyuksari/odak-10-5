begin;

alter table odak.places drop constraint places_capacity_check,
  add constraint places_capacity_check check (capacity between 1 and 30);
alter table odak.reservations drop constraint reservations_party_size_check,
  add constraint reservations_party_size_check check (party_size between 1 and 30);

create function odak.check_quiet_place() returns trigger
language plpgsql set search_path=pg_catalog
as $$
begin
  if new.capacity <> 1 and exists(select 1 from odak.areas where id=new.area_id and code='iki') then
    raise exception using errcode='22023',message='quiet_single_only';
  end if;
  return new;
end
$$;
create trigger quiet_place_capacity before insert or update of capacity,area_id on odak.places
  for each row execute function odak.check_quiet_place();

create table odak.reservation_participants (
  reservation_id uuid not null references odak.reservations(id) on delete cascade,
  position smallint not null check (position between 1 and 30),
  full_name text not null check (length(btrim(full_name)) between 1 and 100),
  channel text not null check (channel in ('email','phone')),
  identity_value text not null,
  booking_day date not null,
  primary key (reservation_id, position),
  unique (reservation_id, channel, identity_value)
);
create index reservation_participant_day on odak.reservation_participants(booking_day, channel, identity_value);
alter table odak.reservation_participants enable row level security;
revoke all on odak.reservation_participants from public, anon, authenticated, odak_booking_writer;

create or replace function odak.create_reservation(
  p_request uuid, p_area text, p_day date, p_time time, p_minutes integer, p_party integer
) returns table (reservation_id uuid, place_code text, status odak.reservation_status)
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_area integer;
  v_now timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_place odak.places%rowtype;
  v_existing odak.reservations%rowtype;
  v_id uuid;
begin
  if p_request is null or p_area is null or p_day is null or not isfinite(p_day)
     or p_time is null or p_time >= time '24:00'
     or p_minutes is null or p_minutes not between 30 and 240 or p_minutes % 30 <> 0
     or p_party is null or p_party not between 1 and 30 then
    raise exception using errcode = '22023', message = 'invalid_plan';
  end if;

  v_start := (p_day + p_time) at time zone 'Europe/Istanbul';
  v_end := v_start + make_interval(mins => p_minutes);

  -- Aynı istemci anahtarının farklı katlarda bile eşzamanlı işlenmesini engelle.
  perform pg_advisory_xact_lock(hashtextextended(p_request::text, 0));
  select r.* into v_existing from odak.reservations r where r.request_id = p_request;
  if found then
    if v_existing.starts_at <> v_start or v_existing.ends_at <> v_end or v_existing.party_size <> p_party
       or not exists (
         select 1 from odak.places p join odak.areas a on a.id = p.area_id
         where p.id = v_existing.place_id and a.code = p_area
       ) then
      raise exception using errcode = '23505', message = 'request_key_conflict';
    end if;
    return query
      select v_existing.id, p.code,
        case when v_existing.status in ('held', 'pending') and v_existing.hold_until <= clock_timestamp()
             then 'expired'::odak.reservation_status else v_existing.status end
      from odak.places p where p.id = v_existing.place_id;
    return;
  end if;

  -- Aynı kata yazan tüm işlevler bu satırı kilitler. Okumalar varsayılan READ COMMITTED altında yenilenir.
  select a.id into v_area from odak.areas a where a.code = p_area and a.active for update;
  if not found then
    raise exception using errcode = '22023', message = 'unknown_area';
  end if;
  v_now := clock_timestamp();
  if v_start <= v_now then
    raise exception using errcode = '22023', message = 'past_start';
  end if;

  with due as (
    select r.id, r.status from odak.reservations r
    join odak.places p on r.place_id = p.id
    where p.area_id = v_area and r.status in ('held', 'pending') and r.hold_until <= v_now
  ), expired as (
    update odak.reservations r set status = 'expired' from due where r.id = due.id
    returning r.id, due.status as old_status
  )
  insert into odak.reservation_events(reservation_id, from_status, to_status)
  select id, old_status, 'expired' from expired;

  if p_area = 'iki' and p_party <> 1 then
    raise exception using errcode = '22023', message = 'quiet_single_only';
  end if;
  if not exists (select 1 from odak.places p where p.area_id = v_area and p.active and p.capacity >= p_party) then
    raise exception using errcode = '22023', message = 'insufficient_capacity';
  end if;

  for v_place in
    select p.* from odak.places p
    where p.area_id = v_area and p.active and p.capacity >= p_party
      and not exists (
        select 1 from odak.reservations r
        where r.place_id = p.id and r.status in ('held', 'pending', 'confirmed')
          and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(v_start, v_end, '[)')
      )
    order by p.capacity, p.code
    for update of p
  loop
    begin
      insert into odak.reservations(request_id, place_id, starts_at, ends_at, party_size, created_at, hold_until)
      select p_request, v_place.id, v_start, v_end, p_party, v_now,
        least(v_start, v_now + make_interval(mins => cfg.checkout_minutes))
      from odak.reservation_settings cfg where cfg.singleton
      returning id into v_id;
    exception when exclusion_violation then
      continue;
    end;

    insert into odak.reservation_events(reservation_id, to_status) values (v_id, 'held');
    return query select v_id, v_place.code, 'held'::odak.reservation_status;
    return;
  end loop;

  raise exception using errcode = '23P01', message = 'no_available_place';
end
$$;

create or replace function odak.availability(p_area text, p_day date, p_time time, p_minutes integer, p_party integer)
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_start timestamptz := (p_day + p_time) at time zone 'Europe/Istanbul';
  v_now timestamptz := clock_timestamp();
  v_area integer;
begin
  if v_start is null or not isfinite(v_start) or p_time >= time '24:00'
     or p_minutes is null or p_minutes not between 30 and 240 or p_minutes % 30 <> 0
     or p_party is null or p_party not between 1 and 30 then
    raise exception using errcode = '22023', message = 'invalid_plan';
  end if;
  if v_start <= v_now then
    raise exception using errcode = '22023', message = 'past_start';
  end if;
  select id into v_area from odak.areas where code = p_area and active;
  if not found then
    raise exception using errcode = '22023', message = 'unknown_area';
  end if;
  if p_area = 'iki' and p_party <> 1 then
    raise exception using errcode = '22023', message = 'quiet_single_only';
  end if;
  if not exists (select 1 from odak.places where area_id = v_area and active and capacity >= p_party) then
    raise exception using errcode = '22023', message = 'insufficient_capacity';
  end if;
  return exists (
    select 1 from odak.places p
    where p.area_id = v_area and p.active and p.capacity >= p_party and not exists (
      select 1 from odak.reservations r where r.place_id = p.id
        and (r.status = 'confirmed' or (r.status in ('held', 'pending') and r.hold_until > v_now))
        and tstzrange(r.starts_at, r.ends_at, '[)') &&
            tstzrange(v_start, v_start + make_interval(mins => p_minutes), '[)')
    )
  );
end
$$;

create function odak.normalize_participant(p_channel text, p_value text)
returns text language plpgsql immutable set search_path=pg_catalog
as $$
declare v text;
begin
  if p_channel = 'email' and length(btrim(p_value)) <= 254 and
      btrim(p_value) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    return lower(btrim(p_value));
  elsif p_channel = 'phone' and btrim(p_value) ~ '^[+]?[0-9 .()-]{7,35}$' then
    v := regexp_replace(p_value, '[^0-9]', '', 'g');
    if v ~ '^0090[0-9]{10}$' then v := substr(v,3);
    elsif v ~ '^0[0-9]{10}$' then v := '9'||v;
    elsif v ~ '^[0-9]{10}$' then v := '90'||v;
    elsif left(v,2)='00' then v := substr(v,3);
    end if;
    if v ~ '^[0-9]{7,15}$' then return v; end if;
  end if;
  return null;
end
$$;

-- Eski yardımcı yalnız aşağıdaki toplu işlemin içinden çağrılır.
revoke execute on function odak.submit_reservation(uuid,uuid,text,text,text) from odak_booking_writer;

create function odak.submit_reservation(p_id uuid, p_request uuid, p_people jsonb)
returns odak.reservation_status language plpgsql security definer set search_path=pg_catalog
as $$
declare
  r odak.reservations%rowtype;
  v_day date;
  v_people jsonb;
  v_status odak.reservation_status;
  v_lock bigint;
  v_first jsonb;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  perform a.id from odak.areas a join odak.places p on p.area_id=a.id
    join odak.reservations x on x.place_id=p.id where x.id=p_id and x.request_id=p_request for update of a;
  select * into r from odak.reservations where id=p_id and request_id=p_request for update;
  if not found then raise exception using errcode='22023',message='unknown_hold'; end if;
  if jsonb_typeof(p_people) is distinct from 'array' then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  if jsonb_array_length(p_people)<>r.party_size then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  select jsonb_agg(jsonb_build_object('name',btrim(entry->>'name'),'channel',entry->>'channel',
    'value',odak.normalize_participant(entry->>'channel',entry->>'value')) order by ord)
    into v_people from jsonb_array_elements(p_people) with ordinality p(entry,ord);
  if exists(select 1 from jsonb_array_elements(v_people) e where
    (e->>'name') is null or length(e->>'name') not between 1 and 100 or (e->>'value') is null) then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  if exists(select 1 from jsonb_array_elements(v_people) e group by e->>'channel', e->>'value' having count(*)>1) then
    raise exception using errcode='22023',message='duplicate_participant';
  end if;
  if r.status in ('held','pending') and r.hold_until <= clock_timestamp() then
    update odak.reservations set status='expired' where id=p_id;
    insert into odak.reservation_events(reservation_id,from_status,to_status) values(p_id,r.status,'expired');
    return 'expired';
  end if;
  if r.submitted_at is not null then
    if v_people = (select jsonb_agg(jsonb_build_object('name',full_name,'channel',channel,'value',identity_value)
         order by position) from odak.reservation_participants where reservation_id=p_id) then return r.status; end if;
    raise exception using errcode='23505',message='submission_conflict';
  end if;
  if r.status <> 'held' then
    raise exception using errcode='22023', message='invalid_transition';
  end if;
  v_day := (r.starts_at at time zone 'Europe/Istanbul')::date;
  -- Kilit sırası tüm taleplerde aynı. Böylece farklı katlarda aynı kişinin eşzamanlı başvuruları da sıralanır.
  for v_lock in select distinct hashtextextended(v_day::text||':'||(e->>'channel')||':'||(e->>'value'), 761)
      from jsonb_array_elements(v_people) e order by 1 loop
    perform pg_advisory_xact_lock(v_lock);
  end loop;
  if exists(
    select 1 from jsonb_array_elements(v_people) e join odak.reservation_participants p
      on p.booking_day=v_day and p.channel=e->>'channel' and p.identity_value=e->>'value'
    join odak.reservations x on x.id=p.reservation_id
    where x.status='confirmed' or (x.status='pending' and x.hold_until>clock_timestamp())
  ) or exists(
    select 1 from jsonb_array_elements(v_people) e join odak.reservation_contacts c
      on c.channel=e->>'channel' and odak.normalize_participant(c.channel,c.contact_value)=e->>'value'
    join odak.reservations x on x.id=c.reservation_id
    where (x.starts_at at time zone 'Europe/Istanbul')::date=v_day
      and (x.status='confirmed' or (x.status='pending' and x.hold_until>clock_timestamp()))
  ) then
    raise exception using errcode='23505',message=case when r.party_size=1 then 'person_day_conflict' else 'participant_day_conflict' end;
  end if;
  v_first := v_people->0;
  v_status := odak.submit_reservation(p_id,p_request,v_first->>'name',v_first->>'channel',v_first->>'value');
  if v_status='pending' then
    insert into odak.reservation_participants(reservation_id,position,full_name,channel,identity_value,booking_day)
      select p_id,ord,entry->>'name',entry->>'channel',entry->>'value',v_day
      from jsonb_array_elements(v_people) with ordinality p(entry,ord);
  end if;
  return v_status;
end
$$;

revoke all on function odak.normalize_participant(text,text),odak.submit_reservation(uuid,uuid,jsonb)
  from public,anon,authenticated;
grant execute on function odak.submit_reservation(uuid,uuid,jsonb) to odak_booking_writer;
commit;
