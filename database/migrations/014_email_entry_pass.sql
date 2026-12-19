begin;

create function odak.email_entry_cards(p_reservation uuid)
returns jsonb language sql security definer set search_path=pg_catalog as $$
  select coalesce((
    select odak.reservation_entry_cards(r.id, r.request_id)
    from odak.reservations r where r.id=p_reservation
  ), '[]'::jsonb)
$$;

revoke all on function odak.email_entry_cards(uuid) from public, anon, authenticated;
grant execute on function odak.email_entry_cards(uuid) to odak_booking_writer;

commit;
