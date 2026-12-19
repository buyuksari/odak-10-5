begin;
drop function odak.reservation_summary(uuid,uuid);
create function odak.reservation_summary(p_id uuid, p_request uuid)
returns table (reference uuid, status odak.reservation_status, area text,
  starts_at timestamptz, ends_at timestamptz, party_size smallint, expires_at timestamptz, place_code text)
language sql security definer set search_path = pg_catalog
as $$
  select r.id,
    case when r.status in ('held', 'pending') and r.hold_until <= clock_timestamp()
         then 'expired'::odak.reservation_status else r.status end,
    a.code, r.starts_at, r.ends_at, r.party_size,
    case when r.status in ('held', 'pending') then r.hold_until end,
    case when r.status = 'confirmed' or (r.status in ('held', 'pending') and r.hold_until > clock_timestamp())
         then p.code end
  from odak.reservations r join odak.places p on p.id = r.place_id
  join odak.areas a on a.id = p.area_id where r.id = p_id and r.request_id = p_request
$$;
revoke all on function odak.reservation_summary(uuid,uuid) from public, anon, authenticated;
grant execute on function odak.reservation_summary(uuid,uuid) to odak_booking_writer;
commit;
