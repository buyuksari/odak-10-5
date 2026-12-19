begin;

alter table odak.reservation_participants
  add column qr_entry uuid not null default gen_random_uuid() unique,
  add column manual_entry uuid not null default gen_random_uuid() unique,
  add column checked_in_at timestamptz,
  add column checked_in_by uuid,
  add constraint entry_record_complete check ((checked_in_at is null) = (checked_in_by is null));

create function odak.reservation_entry_cards(p_reservation uuid, p_request uuid)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'reference',r.id,'position',v.position,'name',v.full_name,
    'starts_at',r.starts_at,'ends_at',r.ends_at,'area',a.name,
    'floor',a.floor_number,'place',p.code,'qr',v.qr_entry,'manual',v.manual_entry
  ) order by v.position),'[]'::jsonb)
  from odak.reservations r join odak.reservation_participants v on v.reservation_id=r.id
  join odak.places p on p.id=r.place_id join odak.areas a on a.id=p.area_id
  where r.id=p_reservation and r.request_id=p_request and r.status='confirmed'
    and clock_timestamp()<r.ends_at
$$;

create function odak.entry_operation(p_actor uuid,p_kind text,p_token uuid,p_check_in boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  v_reservation uuid;
  v_position smallint;
  r odak.reservations%rowtype;
  v odak.reservation_participants%rowtype;
  v_area odak.areas%rowtype;
  v_place odak.places%rowtype;
  v_now timestamptz;
  v_state text;
begin
  if not exists(select 1 from odak.admin_memberships where user_id=p_actor and active) then
    return null;
  end if;
  select reservation_id,position into v_reservation,v_position from odak.reservation_participants
  where (p_kind='qr' and qr_entry=p_token) or (p_kind='manual' and manual_entry=p_token);
  if not found then return jsonb_build_object('state','invalid'); end if;
  select * into r from odak.reservations where id=v_reservation for update;
  if not found then return jsonb_build_object('state','invalid'); end if;
  select * into v from odak.reservation_participants
    where reservation_id=v_reservation and position=v_position for update;
  if not found then return jsonb_build_object('state','invalid'); end if;
  v_now := clock_timestamp();
  v_state := case
    when r.status in ('held','pending') and r.hold_until<=v_now then 'expired'
    when r.status<>'confirmed' then r.status::text
    when v_now>=r.ends_at then 'expired'
    when v.checked_in_at is not null then 'already_checked_in'
    when v_now<r.starts_at then 'too_early'
    else 'eligible' end;
  if v_state='eligible' and p_check_in then
    update odak.reservation_participants set checked_in_at=v_now,checked_in_by=p_actor
      where reservation_id=v_reservation and position=v_position and checked_in_at is null
      returning * into v;
    v_state:='checked_in';
  end if;
  select * into v_place from odak.places where id=r.place_id;
  select * into v_area from odak.areas where id=v_place.area_id;
  return jsonb_build_object('state',v_state,'reference',r.id,'name',v.full_name,
    'position',v.position,'area',v_area.name,'floor',v_area.floor_number,'place',v_place.code,
    'starts_at',r.starts_at,'ends_at',r.ends_at,'checked_in_at',v.checked_in_at,
    'group', (select jsonb_agg(jsonb_build_object('name',g.full_name,'checked_in_at',g.checked_in_at)
      order by g.position) from odak.reservation_participants g where g.reservation_id=r.id));
end;
$$;

revoke all on function odak.reservation_entry_cards(uuid,uuid),
  odak.entry_operation(uuid,text,uuid,boolean) from public, anon, authenticated;
grant execute on function odak.reservation_entry_cards(uuid,uuid) to odak_booking_writer;
grant execute on function odak.entry_operation(uuid,text,uuid,boolean) to odak_admin_bridge;

commit;
