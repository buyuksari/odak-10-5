begin;

-- Bağlantı parolası olmayan yetki rolü. Sonraki aşamada ayrı sunucu kimliğine verilir.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'odak_booking_writer') then
    create role odak_booking_writer nologin;
  end if;
end
$$;

create function odak.is_admin() returns boolean
language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(auth.jwt() ->> 'aal' = 'aal2', false)
    and exists (select 1 from odak.admin_memberships m where m.user_id = auth.uid() and m.active)
$$;

create function odak.create_reservation(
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
     or p_minutes is null or p_minutes not between 30 and 480 or p_minutes % 30 <> 0
     or p_party is null or p_party not between 1 and 12 then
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

-- The request UUID is a secret server-side capability, never a public reservation ID.
create function odak.submit_reservation(p_id uuid, p_request uuid, p_name text, p_channel text, p_contact text)
returns odak.reservation_status
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_row odak.reservations%rowtype;
  v_now timestamptz;
begin
  perform a.id from odak.areas a
    join odak.places p on p.area_id = a.id join odak.reservations r on r.place_id = p.id
    where r.id = p_id and r.request_id = p_request for update of a;
  select * into v_row from odak.reservations r
    where r.id = p_id and r.request_id = p_request for update;
  if not found then
    raise exception using errcode = '22023', message = 'unknown_hold';
  end if;

  v_now := clock_timestamp();
  if v_row.status in ('held', 'pending') and v_row.hold_until <= v_now then
    update odak.reservations set status = 'expired' where id = p_id;
    insert into odak.reservation_events(reservation_id, from_status, to_status)
    values (p_id, v_row.status, 'expired');
    return 'expired';
  end if;
  if v_row.submitted_at is not null then
    if exists (select 1 from odak.reservation_contacts c where c.reservation_id = p_id
        and c.full_name = btrim(p_name) and c.channel = p_channel and c.contact_value = btrim(p_contact)) then
      return v_row.status;
    end if;
    raise exception using errcode = '23505', message = 'submission_conflict';
  end if;
  if v_row.status <> 'held' then
    raise exception using errcode = '22023', message = 'invalid_transition';
  end if;

  insert into odak.reservation_contacts(reservation_id, full_name, channel, contact_value)
  values (p_id, btrim(p_name), p_channel, btrim(p_contact));
  update odak.reservations
    set status = 'pending', submitted_at = v_now,
      hold_until = least(v_row.starts_at, v_now + make_interval(mins => cfg.approval_minutes))
    from odak.reservation_settings cfg where id = p_id and cfg.singleton;
  insert into odak.reservation_events(reservation_id, from_status, to_status)
    values (p_id, 'held', 'pending');
  return 'pending';
end
$$;

create function odak.change_status(p_id uuid, p_status odak.reservation_status)
returns odak.reservation_status
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_row odak.reservations%rowtype;
begin
  if not odak.is_admin() then
    raise exception using errcode = '42501', message = 'admin_required';
  end if;
  perform a.id from odak.areas a
    join odak.places p on p.area_id = a.id join odak.reservations r on r.place_id = p.id
    where r.id = p_id for update of a;
  select * into v_row from odak.reservations r where r.id = p_id for update;
  if not found then
    raise exception using errcode = '22023', message = 'unknown_reservation';
  end if;
  if v_row.status in ('held', 'pending') and v_row.hold_until <= clock_timestamp() then
    update odak.reservations set status = 'expired' where id = p_id;
    insert into odak.reservation_events(reservation_id, from_status, to_status)
    values (p_id, v_row.status, 'expired');
    return 'expired';
  end if;
  if (v_row.status = 'pending' and p_status in ('confirmed', 'cancelled'))
      or (v_row.status in ('held', 'confirmed') and p_status = 'cancelled') then
    update odak.reservations set status = p_status where id = p_id;
    insert into odak.reservation_events(reservation_id, from_status, to_status, actor_id)
    values (p_id, v_row.status, p_status, auth.uid());
    return p_status;
  end if;
  raise exception using errcode = '22023', message = 'invalid_transition';
end
$$;

revoke all on schema odak from public, anon, authenticated;
revoke all on all tables in schema odak from public, anon, authenticated;
revoke all on all functions in schema odak from public, anon, authenticated;
grant usage on schema odak to authenticated, odak_booking_writer;
grant execute on function odak.create_reservation(uuid,text,date,time,integer,integer),
  odak.submit_reservation(uuid,uuid,text,text,text) to odak_booking_writer;
grant execute on function odak.is_admin(), odak.change_status(uuid,odak.reservation_status) to authenticated;
grant select on odak.areas, odak.places, odak.reservations, odak.reservation_contacts, odak.reservation_events to authenticated;

alter table odak.areas enable row level security;
alter table odak.places enable row level security;
alter table odak.reservations enable row level security;
alter table odak.reservation_contacts enable row level security;
alter table odak.reservation_events enable row level security;
alter table odak.admin_memberships enable row level security;
alter table odak.reservation_settings enable row level security;

create policy admin_read on odak.areas for select to authenticated using ((select odak.is_admin()));
create policy admin_read on odak.places for select to authenticated using ((select odak.is_admin()));
create policy admin_read on odak.reservations for select to authenticated using ((select odak.is_admin()));
create policy admin_read on odak.reservation_contacts for select to authenticated using ((select odak.is_admin()));
create policy admin_read on odak.reservation_events for select to authenticated using ((select odak.is_admin()));
commit;
