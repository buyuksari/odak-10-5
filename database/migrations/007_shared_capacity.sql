begin;
alter table odak.reservations add column shared_capacity boolean not null default false;
alter table odak.reservation_participants add column alternate_identity text;

do $$
declare constraint_name text;
begin
  select conname into strict constraint_name from pg_constraint
    where conrelid='odak.reservations'::regclass and contype='x';
  execute format('alter table odak.reservations drop constraint %I',constraint_name);
end
$$;
update odak.reservations r set shared_capacity=true from odak.places p join odak.areas a on a.id=p.area_id
where r.place_id=p.id and a.code in ('bahce','zemin','bir');

set local search_path=odak,extensions,pg_catalog;
alter table odak.reservations add constraint exclusive_place_time
  exclude using gist (place_id with =, tstzrange(starts_at,ends_at,'[)') with &&)
  where (not shared_capacity and status in ('held','pending','confirmed'));
create index shared_place_time on odak.reservations using gist (place_id,tstzrange(starts_at,ends_at,'[)'))
  where (shared_capacity and status in ('held','pending','confirmed'));

-- Her değişim noktasındaki etkin kişi sayısını ölç. Birbirini kesmeyen grupları toplama.
create function odak.can_fit(p_place integer,p_start timestamptz,p_end timestamptz,p_party integer,
  p_limit integer,p_shared boolean,p_skip uuid default null)
returns boolean language sql volatile set search_path=pg_catalog as $$
  with occupied as materialized (
    select starts_at,ends_at,party_size from odak.reservations
    where place_id=p_place and id is distinct from p_skip
      and (status='confirmed' or (status in ('held','pending') and hold_until>clock_timestamp()))
      and starts_at<p_end and ends_at>p_start
  ), points as (
    select p_start as at union select starts_at from occupied where starts_at>p_start
  )
  select p_party<=p_limit and case when p_shared then not exists (
    select 1 from points where p_party+coalesce((select sum(party_size) from occupied
      where starts_at<=points.at and ends_at>points.at),0)>p_limit
  ) else not exists(select 1 from occupied) end
$$;

create function odak.enforce_place_capacity()
returns trigger language plpgsql set search_path=pg_catalog as $$
declare v_limit integer;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='25001',message='capacity_requires_read_committed';
  end if;
  select p.capacity,a.code in ('bahce','zemin','bir') into strict v_limit,new.shared_capacity
  from odak.places p join odak.areas a on a.id=p.area_id where p.id=new.place_id for update of p;
  if (new.status='confirmed' or (new.status in ('held','pending') and new.hold_until>clock_timestamp())) and not odak.can_fit(new.place_id,new.starts_at,new.ends_at,
    new.party_size,v_limit,new.shared_capacity,new.id) then
    raise exception using errcode='23P01',message='no_available_place';
  end if;
  return new;
end
$$;
create trigger place_capacity_guard before insert or update of place_id,starts_at,ends_at,party_size,status,hold_until,shared_capacity
on odak.reservations for each row execute function odak.enforce_place_capacity();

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
      and odak.can_fit(p.id,v_start,v_end,p_party,p.capacity,p_area in ('bahce','zemin','bir'))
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
    where p.area_id = v_area and p.active and p.capacity >= p_party and
      odak.can_fit(p.id,v_start,v_start+make_interval(mins=>p_minutes),p_party,p.capacity,p_area in ('bahce','zemin','bir'))
  );
end
$$;

create or replace function odak.submit_reservation(p_id uuid, p_request uuid, p_people jsonb)
returns odak.reservation_status language plpgsql security definer set search_path=pg_catalog
as $$
declare
  r odak.reservations%rowtype;
  v_day date;
  v_end_day date;
  v_keys jsonb;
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
    'value',odak.normalize_participant(entry->>'channel',entry->>'value'),
    'alternate',odak.normalize_participant(case when entry->>'channel'='email' then 'phone' else 'email' end,entry->>'alternate')) order by ord)
    into v_people from jsonb_array_elements(p_people) with ordinality p(entry,ord);
  if exists(select 1 from jsonb_array_elements(v_people) e where
    (e->>'name') is null or length(e->>'name') not between 1 and 100 or (e->>'value') is null) then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  if exists(select 1 from jsonb_array_elements(p_people) with ordinality e(entry,ord)
     where nullif(btrim(entry->>'alternate'),'') is not null and v_people->((ord-1)::int)->>'alternate' is null) then
    raise exception using errcode='22023',message='invalid_participants';
  end if;
  select jsonb_agg(jsonb_build_object('channel',channel,'value',value)) into v_keys from (
    select e->>'channel' channel,e->>'value' value from jsonb_array_elements(v_people) e
    union all select case when e->>'channel'='email' then 'phone' else 'email' end,e->>'alternate'
      from jsonb_array_elements(v_people) e where e->>'alternate' is not null
  ) k;
  if exists(select 1 from jsonb_array_elements(v_keys) e group by e->>'channel',e->>'value' having count(*)>1) then
    raise exception using errcode='22023',message='duplicate_participant';
  end if;
  if r.status in ('held','pending') and r.hold_until <= clock_timestamp() then
    update odak.reservations set status='expired' where id=p_id;
    insert into odak.reservation_events(reservation_id,from_status,to_status) values(p_id,r.status,'expired');
    return 'expired';
  end if;
  if r.submitted_at is not null then
    if v_people = (select jsonb_agg(jsonb_build_object('name',full_name,'channel',channel,'value',identity_value,'alternate',alternate_identity)
         order by position) from odak.reservation_participants where reservation_id=p_id) then return r.status; end if;
    raise exception using errcode='23505',message='submission_conflict';
  end if;
  if r.status <> 'held' then
    raise exception using errcode='22023', message='invalid_transition';
  end if;
  v_day := (r.starts_at at time zone 'Europe/Istanbul')::date;
  v_end_day := ((r.ends_at - interval '1 microsecond') at time zone 'Europe/Istanbul')::date;
  for v_lock in select distinct hashtextextended((v_day+d)::text||':'||(e->>'channel')||':'||(e->>'value'),761)
      from generate_series(0,v_end_day-v_day) d cross join jsonb_array_elements(v_keys) e order by 1 loop
    perform pg_advisory_xact_lock(v_lock);
  end loop;
  if exists (
    select 1 from odak.reservations x where x.id<>p_id
      and x.starts_at < ((v_end_day+1)::timestamp at time zone 'Europe/Istanbul')
      and x.ends_at > (v_day::timestamp at time zone 'Europe/Istanbul')
      and (x.status='confirmed' or (x.status='pending' and x.hold_until>clock_timestamp()))
      and (
        exists(select 1 from odak.reservation_participants p cross join jsonb_array_elements(v_keys) e
          where p.reservation_id=x.id and ((p.channel=e->>'channel' and p.identity_value=e->>'value')
            or (p.channel<>e->>'channel' and p.alternate_identity=e->>'value')))
        or exists(select 1 from odak.reservation_contacts c cross join jsonb_array_elements(v_keys) e
          where c.reservation_id=x.id and c.channel=e->>'channel'
            and odak.normalize_participant(c.channel,c.contact_value)=e->>'value')
      )
  ) then
    raise exception using errcode='23505',message=case when r.party_size=1 then 'person_day_conflict' else 'participant_day_conflict' end;
  end if;
  v_first := v_people->0;
  v_status := odak.submit_reservation(p_id,p_request,v_first->>'name',v_first->>'channel',v_first->>'value');
  if v_status='pending' then
    insert into odak.reservation_participants(reservation_id,position,full_name,channel,identity_value,booking_day,alternate_identity)
      select p_id,ord,entry->>'name',entry->>'channel',entry->>'value',v_day,entry->>'alternate'
      from jsonb_array_elements(v_people) with ordinality p(entry,ord);
  end if;
  return v_status;
end
$$;

create or replace function odak.admin_operation(p_actor uuid,p_op text,p jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
declare
  data jsonb;
  area integer;
  old_place odak.places%rowtype;
  place integer;
  v_capacity integer;
  v_active boolean;
  id_ref uuid;
  state odak.reservation_status;
  start_at timestamptz;
  end_at timestamptz;
  now_at timestamptz := clock_timestamp();
begin
  if not exists(select 1 from odak.admin_memberships m where m.user_id=p_actor and m.active) then
    raise exception using errcode='42501', message='admin_required';
  end if;
  if p_op in ('reservations','overview') then
    start_at := (coalesce((p->>'date')::date,(now_at at time zone 'Europe/Istanbul')::date))::timestamp
      at time zone 'Europe/Istanbul';
    end_at := ((start_at at time zone 'Europe/Istanbul')::date + coalesce((p->>'days')::integer,1))::timestamp
      at time zone 'Europe/Istanbul';
    if p_op='reservations' then
      select coalesce(jsonb_agg(to_jsonb(x)), '[]') into data from (
        select r.id as reference,r.starts_at,r.ends_at,r.party_size,a.code as area,a.name as area_name,
          pl.code as place,s.state as status
        from odak.reservations r join odak.places pl on pl.id=r.place_id join odak.areas a on a.id=pl.area_id
        cross join lateral (select case when r.status in ('held','pending') and r.hold_until <= now_at
          then 'expired'::odak.reservation_status else r.status end as state) s
        where (p->>'reference' is not null or (r.starts_at < end_at and r.ends_at > start_at))
          and (p->>'area' is null or a.code=p->>'area')
          and (p->>'place' is null or pl.code=p->>'place')
          and (p->>'status' is null or s.state::text=p->>'status')
          and (p->>'reference' is null or r.id=(p->>'reference')::uuid)
        order by r.starts_at,r.id limit 250
      ) x;
      return data;
    end if;
    return jsonb_build_object(
      'today_requests',(select count(*) from odak.reservations where submitted_at>=start_at and submitted_at<end_at),
      'states',(select coalesce(jsonb_object_agg(s,n),'{}') from (
        select case when status in ('held','pending') and hold_until<=now_at then 'expired' else status end as s,count(*) n
        from odak.reservations group by 1) c),
      'at',now_at,
      'occupancy',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
        select a.name,a.code,count(pl.id) as places,coalesce(sum(pl.capacity),0) as seat_capacity,
          case when a.code in ('bahce','zemin','bir') then 'seats' when a.code='toplanti' then 'rooms' else 'places' end as unit,
          coalesce(sum((select sum(r.party_size) from odak.reservations r where r.place_id=pl.id
            and r.starts_at<=now_at and r.ends_at>now_at and (r.status='confirmed' or
              (r.status in ('held','pending') and r.hold_until>now_at)))),0) as occupied_seats,
          count(pl.id) filter(where exists(select 1 from odak.reservations r where r.place_id=pl.id
            and r.starts_at<=now_at and r.ends_at>now_at and
            (r.status='confirmed' or (r.status in ('held','pending') and r.hold_until>now_at)))) as occupied
        from odak.areas a left join odak.places pl on pl.area_id=a.id and pl.active where a.active
        group by a.id order by a.floor_number) x),
      'upcoming',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
        select r.id as reference,r.starts_at,r.status,a.name as area_name,pl.code as place
        from odak.reservations r join odak.places pl on pl.id=r.place_id join odak.areas a on a.id=pl.area_id
        where r.starts_at>=now_at and (r.status='confirmed' or (r.status='pending' and r.hold_until>now_at))
        order by r.starts_at limit 8) x));
  elsif p_op='detail' then
    select jsonb_build_object('reference',r.id,'starts_at',r.starts_at,'ends_at',r.ends_at,'party_size',r.party_size,
      'area_name',a.name,'place',pl.code,'created_at',r.created_at,'submitted_at',r.submitted_at,'hold_until',r.hold_until,
      'status',case when r.status in ('held','pending') and r.hold_until<=now_at then 'expired' else r.status end,
      'participants',(select coalesce(jsonb_agg(jsonb_build_object('position',p.position,'name',p.full_name,
        'channel',p.channel,'value',p.identity_value,'alternate',p.alternate_identity) order by p.position),'[]')
        from odak.reservation_participants p where p.reservation_id=r.id),
      'contact',case when c.reservation_id is not null then jsonb_build_object('name',c.full_name,'channel',c.channel,'value',c.contact_value) end)
      into data from odak.reservations r join odak.places pl on pl.id=r.place_id join odak.areas a on a.id=pl.area_id
      left join odak.reservation_contacts c on c.reservation_id=r.id where r.id=(p->>'reference')::uuid;
    return data;
  elsif p_op in ('confirm','cancel') then
    id_ref := (p->>'reference')::uuid;
    state := odak.api_admin_transition(id_ref,case when p_op='confirm' then 'confirmed'::odak.reservation_status
      else 'cancelled'::odak.reservation_status end,p_actor);
    return jsonb_build_object('status',state);
  elsif p_op='inventory' then
    return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select a.id,a.code,a.name,a.floor_number,a.active,
        (select coalesce(jsonb_agg(to_jsonb(y)),'[]') from
          (select id,code,capacity,active from odak.places where area_id=a.id order by code) y) as places
      from odak.areas a order by a.floor_number) x);
  elsif p_op='settings' then
    return (select jsonb_build_object('checkout_minutes',checkout_minutes,'approval_minutes',approval_minutes)
      from odak.reservation_settings where singleton);
  elsif p_op='history' then
    return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
      select actor_id,action,target,occurred_at from odak.admin_events
      union all
      select actor_id,'reservation_'||to_status::text,reservation_id::text,occurred_at
        from odak.reservation_events where actor_id is not null
      order by occurred_at desc limit 100) x);
  elsif p_op in ('add_place','edit_place','toggle_area') then
    place := (p->>'id')::integer;
    if p_op='edit_place' then
      select area_id into area from odak.places where id=place;
    else area := (p->>'area_id')::integer;
    end if;
    perform id from odak.areas where id=area for update;
    if not found then return null; end if;
    if p_op='toggle_area' then
      if not (p->>'active')::boolean and exists(
        select 1 from odak.reservations r join odak.places pl on pl.id=r.place_id where pl.area_id=area and
        r.ends_at>clock_timestamp() and (r.status='confirmed' or
          (r.status in ('held','pending') and r.hold_until>clock_timestamp()))) then
        raise exception using errcode='23P01',message='inventory_in_use';
      end if;
      update odak.areas set active=(p->>'active')::boolean where id=area;
      insert into odak.admin_events(actor_id,action,target) values(p_actor,p_op,area::text);
      return jsonb_build_object('id',area);
    end if;
    v_capacity := (p->>'capacity')::integer;
    v_active := (p->>'active')::boolean;
    if p_op='add_place' then
      insert into odak.places(area_id,code,capacity,active) values(area,p->>'code',v_capacity,v_active) returning id into place;
    else
      select * into old_place from odak.places where id=place for update;
      if exists(select 1 from odak.reservations r where r.place_id=place and r.ends_at>clock_timestamp() and
        (r.status='confirmed' or (r.status in ('held','pending') and r.hold_until>clock_timestamp()))
        and (not v_active or v_capacity<old_place.capacity or p->>'code'<>old_place.code)) then
        raise exception using errcode='23P01', message='inventory_in_use';
      end if;
      update odak.places set code=p->>'code',capacity=v_capacity,active=v_active where id=place;
    end if;
    insert into odak.admin_events(actor_id,action,target) values(p_actor,p_op,place::text);
    return jsonb_build_object('id',place);
  elsif p_op='save_settings' then
    update odak.reservation_settings set checkout_minutes=(p->>'checkout_minutes')::integer,
      approval_minutes=(p->>'approval_minutes')::integer where singleton;
    insert into odak.admin_events(actor_id,action,target) values(p_actor,p_op,'reservation_settings');
    return jsonb_build_object('ok',true);
  end if;
  return null;
end
$$;

revoke all on function odak.can_fit(integer,timestamptz,timestamptz,integer,integer,boolean,uuid),
  odak.enforce_place_capacity() from public,anon,authenticated,odak_booking_writer;
commit;
