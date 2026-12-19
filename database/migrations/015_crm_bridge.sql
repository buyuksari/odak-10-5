begin;

-- CRM köprüsü: yalnız sunucu tarafındaki odak_admin_bridge rolü çağırabilir.
create function odak.crm_list_reservations(p_days_back integer default 30, p_days_ahead integer default 60)
returns jsonb language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  from (
    select r.id as reference, r.starts_at, r.ends_at, r.created_at, r.party_size::integer as party_size,
      a.code as area, a.name as area_name, pl.code as place,
      case when r.status in ('held', 'pending') and r.hold_until < pg_catalog.clock_timestamp()
           then 'expired' else r.status::text end as status,
      coalesce(c.full_name, 'Web Müşterisi') as full_name,
      coalesce(c.channel, 'phone') as channel,
      coalesce(c.contact_value, '') as contact_value
    from odak.reservations r
    join odak.places pl on pl.id = r.place_id
    join odak.areas a on a.id = pl.area_id
    left join odak.reservation_contacts c on c.reservation_id = r.id
    where r.status <> 'held'
      and r.starts_at >= pg_catalog.clock_timestamp() - pg_catalog.make_interval(days => greatest(0, least(coalesce(p_days_back, 30), 365)))
      and r.starts_at <= pg_catalog.clock_timestamp() + pg_catalog.make_interval(days => greatest(0, least(coalesce(p_days_ahead, 60), 365)))
    order by r.created_at desc
    limit 250
  ) x
$$;

revoke all on function odak.crm_list_reservations(integer, integer) from public;
grant execute on function odak.crm_list_reservations(integer, integer) to odak_admin_bridge;

-- CRM köprüsü: onay / iptal geçişi (actor_id null: işlem köprü hesabından gelir).
create function odak.crm_transition_reservation(p_id uuid, p_action text)
returns text language plpgsql security definer set search_path = pg_catalog
as $$
declare
  v_row odak.reservations%rowtype;
  v_to odak.reservation_status;
begin
  if p_action is null or p_action not in ('confirm', 'cancel') then
    raise exception using errcode = '22023', message = 'invalid_action';
  end if;
  -- change_status ile aynı kilit sırası: önce alan, sonra rezervasyon.
  perform a.id from odak.areas a
    join odak.places p on p.area_id = a.id join odak.reservations r on r.place_id = p.id
    where r.id = p_id for update of a;
  select * into v_row from odak.reservations r where r.id = p_id for update;
  if not found then
    return null;
  end if;
  if v_row.status in ('held', 'pending') and v_row.hold_until <= pg_catalog.clock_timestamp() then
    update odak.reservations set status = 'expired' where id = p_id;
    insert into odak.reservation_events(reservation_id, from_status, to_status, actor_id)
    values (p_id, v_row.status, 'expired', null);
    return 'expired';
  end if;
  if p_action = 'confirm' then
    if v_row.status = 'confirmed' then
      return 'confirmed';
    elsif v_row.status <> 'pending' then
      raise exception using errcode = '22023', message = 'invalid_transition';
    end if;
    v_to := 'confirmed';
  else
    if v_row.status in ('cancelled', 'expired') then
      return v_row.status::text;
    elsif v_row.status not in ('pending', 'confirmed') then
      raise exception using errcode = '22023', message = 'invalid_transition';
    end if;
    v_to := 'cancelled';
  end if;
  update odak.reservations set status = v_to where id = p_id;
  insert into odak.reservation_events(reservation_id, from_status, to_status, actor_id)
  values (p_id, v_row.status, v_to, null);
  return v_to::text;
end
$$;

revoke all on function odak.crm_transition_reservation(uuid, text) from public;
grant execute on function odak.crm_transition_reservation(uuid, text) to odak_admin_bridge;

commit;
