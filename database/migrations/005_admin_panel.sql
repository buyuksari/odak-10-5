begin;
create table odak.admin_sessions (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references odak.admin_memberships(user_id) on delete cascade,
  expires_at timestamptz not null
);
create index admin_sessions_expiry_idx on odak.admin_sessions(expires_at);
create table odak.admin_events (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target text not null,
  occurred_at timestamptz not null default clock_timestamp()
);
alter table odak.admin_events enable row level security;
alter table odak.admin_sessions enable row level security;

create function odak.admin_session(p_action text, p_digest text, p_actor uuid, p_expiry timestamptz)
returns uuid language plpgsql security definer set search_path=pg_catalog
as $$
declare v_actor uuid;
begin
  if p_action = 'open' then
    if p_expiry <= clock_timestamp() or p_expiry > clock_timestamp() + interval '30 minutes' then
      raise exception using errcode='22023', message='invalid_session_expiry';
    end if;
    delete from odak.admin_sessions where expires_at <= clock_timestamp();
    insert into odak.admin_sessions(digest,user_id,expires_at)
      select p_digest,user_id,p_expiry from odak.admin_memberships where user_id=p_actor and active
      returning user_id into v_actor;
  elsif p_action = 'close' then
    delete from odak.admin_sessions where digest=p_digest;
  elsif p_action = 'read' then
    select s.user_id into v_actor from odak.admin_sessions s
      join odak.admin_memberships m using (user_id)
      where s.digest=p_digest and s.expires_at>clock_timestamp() and m.active;
  end if;
  return v_actor;
end
$$;

create function odak.admin_operation(p_actor uuid,p_op text,p jsonb)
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
        select a.name,a.code,count(pl.id) as places,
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

revoke all on function odak.admin_session(text,text,uuid,timestamptz),
  odak.admin_operation(uuid,text,jsonb) from public,anon,authenticated,odak_booking_writer;
grant execute on function odak.admin_session(text,text,uuid,timestamptz),
  odak.admin_operation(uuid,text,jsonb) to odak_admin_bridge;
commit;
