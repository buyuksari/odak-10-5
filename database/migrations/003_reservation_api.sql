begin;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'odak_admin_bridge') then
    create role odak_admin_bridge nologin;
  end if;
end
$$;

create function odak.list_areas()
returns table (code text, name text, floor_number smallint, max_party smallint)
language sql stable security definer set search_path = pg_catalog
as $$
  select a.code, a.name, a.floor_number, max(p.capacity)
  from odak.areas a join odak.places p on p.area_id = a.id and p.active
  where a.active group by a.id order by a.floor_number, a.code
$$;

create function odak.availability(p_area text, p_day date, p_time time, p_minutes integer, p_party integer)
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_start timestamptz := (p_day + p_time) at time zone 'Europe/Istanbul';
  v_now timestamptz := clock_timestamp();
  v_area integer;
begin
  if v_start is null or not isfinite(v_start) or p_time >= time '24:00'
     or p_minutes is null or p_minutes not between 30 and 480 or p_minutes % 30 <> 0
     or p_party is null or p_party not between 1 and 12 then
    raise exception using errcode = '22023', message = 'invalid_plan';
  end if;
  if v_start <= v_now then
    raise exception using errcode = '22023', message = 'past_start';
  end if;
  select id into v_area from odak.areas where code = p_area and active;
  if not found then
    raise exception using errcode = '22023', message = 'unknown_area';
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

create function odak.reservation_summary(p_id uuid, p_request uuid)
returns table (reference uuid, status odak.reservation_status, area text,
  starts_at timestamptz, ends_at timestamptz, party_size smallint, expires_at timestamptz)
language sql security definer set search_path = pg_catalog
as $$
  select r.id,
    case when r.status in ('held', 'pending') and r.hold_until <= clock_timestamp()
         then 'expired'::odak.reservation_status else r.status end,
    a.code, r.starts_at, r.ends_at, r.party_size,
    case when r.status in ('held', 'pending') then r.hold_until end
  from odak.reservations r join odak.places p on p.id = r.place_id
  join odak.areas a on a.id = p.area_id where r.id = p_id and r.request_id = p_request
$$;

create function odak.cancel_hold(p_id uuid, p_request uuid)
returns odak.reservation_status language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_row odak.reservations%rowtype;
  v_status odak.reservation_status;
begin
  perform a.id from odak.areas a join odak.places p on p.area_id = a.id
    join odak.reservations r on r.place_id = p.id where r.id = p_id and r.request_id = p_request for update of a;
  select * into v_row from odak.reservations where id = p_id and request_id = p_request for update;
  if not found then raise exception using errcode = '22023', message = 'unknown_hold'; end if;
  if v_row.status in ('cancelled', 'expired') and v_row.submitted_at is null then return v_row.status; end if;
  if v_row.status <> 'held' then raise exception using errcode = '22023', message = 'invalid_transition'; end if;
  v_status := case when v_row.hold_until <= clock_timestamp() then 'expired' else 'cancelled' end;
  update odak.reservations set status = v_status where id = p_id;
  insert into odak.reservation_events(reservation_id, from_status, to_status) values (p_id, 'held', v_status);
  return v_status;
end
$$;

-- Bu çağrı yalnız doğrulanmış JWT ile çalışan ayrı yönetim bağlantısına verilir.
create function odak.api_admin_transition(p_id uuid, p_status odak.reservation_status, p_actor uuid)
returns odak.reservation_status language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if p_actor is null then raise exception using errcode = '42501', message = 'admin_required'; end if;
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_actor, 'aal', 'aal2')::text, true);
  return odak.change_status(p_id, p_status);
end
$$;

revoke all on function odak.list_areas(), odak.availability(text,date,time,integer,integer),
  odak.reservation_summary(uuid,uuid), odak.cancel_hold(uuid,uuid),
  odak.api_admin_transition(uuid,odak.reservation_status,uuid) from public, anon, authenticated;
grant execute on function odak.list_areas(), odak.availability(text,date,time,integer,integer),
  odak.reservation_summary(uuid,uuid), odak.cancel_hold(uuid,uuid) to odak_booking_writer;
grant usage on schema odak to odak_admin_bridge;
grant execute on function odak.api_admin_transition(uuid,odak.reservation_status,uuid) to odak_admin_bridge;
commit;
