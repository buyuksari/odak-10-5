begin;
set local time zone 'UTC';
update odak.places set active=false where code in ('T-02','T-03');
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into odak.admin_memberships values ('00000000-0000-4000-8000-000000000001', true);

do $$
declare
  d date := (now() at time zone 'Europe/Istanbul')::date + 1;
  k uuid := gen_random_uuid();
  r record;
  again record;
begin
  select * into r from odak.create_reservation(k, 'toplanti', d, '23:30', 120, 1);
  if r.place_code <> 'T-01' or r.status <> 'held' then raise exception 'assignment'; end if;
  if not exists (select 1 from odak.reservations where id = r.reservation_id
    and starts_at = ((d + time '20:30') at time zone 'UTC')
    and ends_at at time zone 'Europe/Istanbul' = (d+1) + time '01:30')
    then raise exception 'midnight_or_timezone'; end if;

  select * into again from odak.create_reservation(k, 'toplanti', d, '23:30', 120, 1);
  if again.reservation_id <> r.reservation_id then raise exception 'idempotency'; end if;
  begin
    perform odak.create_reservation(k, 'toplanti', d, '23:30', 90, 1);
    raise exception 'changed_request_accepted';
  exception when unique_violation then null;
  end;

  begin
    perform odak.create_reservation(gen_random_uuid(), 'toplanti', d, '23:45', 120, 1);
    raise exception 'overlap_accepted';
  exception when exclusion_violation then null;
  end;
  begin
    insert into odak.reservations(request_id, place_id, starts_at, ends_at, party_size, hold_until)
    select gen_random_uuid(), place_id, starts_at, ends_at, party_size, now() + interval '5 minutes'
    from odak.reservations where id = r.reservation_id;
    raise exception 'table_overlap_accepted';
  exception when exclusion_violation then null;
  end;

  select * into again from odak.create_reservation(gen_random_uuid(), 'toplanti', d+1, '01:30', 30, 1);
  if again.place_code <> r.place_code then raise exception 'adjacent_not_accepted'; end if;

  begin
    perform odak.create_reservation(gen_random_uuid(), 'iki', d, '12:00', 30, 2);
    raise exception 'capacity_accepted';
  exception when invalid_parameter_value then
    if sqlerrm <> 'quiet_single_only' then raise; end if;
  end;
  begin
    perform odak.create_reservation(gen_random_uuid(), 'toplanti', d-2, '12:00', 30, 2);
    raise exception 'past_accepted';
  exception when invalid_parameter_value then
    if sqlerrm <> 'past_start' then raise; end if;
  end;

  if exists (select 1 from odak.reservation_contacts where reservation_id = r.reservation_id) then
    raise exception 'hold_stored_contact';
  end if;
  if not exists (select 1 from odak.reservations where id = r.reservation_id
      and hold_until - created_at = interval '15 minutes') then raise exception 'checkout_ttl'; end if;
  update odak.reservation_settings set approval_minutes = 45;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform odak.change_status(r.reservation_id, 'confirmed');
    raise exception 'mfa_bypassed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  begin
    perform odak.change_status(r.reservation_id, 'confirmed');
    raise exception 'unsubmitted_hold_confirmed';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform odak.submit_reservation(r.reservation_id, gen_random_uuid(), '[{"name":"Örnek","channel":"email","value":"a@example.invalid"}]'::jsonb);
    raise exception 'invalid_request_key_accepted';
  exception when invalid_parameter_value then null;
  end;
  if odak.submit_reservation(r.reservation_id, k, '[{"name":"Örnek","channel":"email","value":"a@example.invalid"}]'::jsonb) <> 'pending'
    then raise exception 'submit'; end if;
  if not exists (select 1 from odak.reservations where id = r.reservation_id
      and hold_until - submitted_at = interval '45 minutes') then raise exception 'approval_ttl'; end if;
  if odak.submit_reservation(r.reservation_id, k, '[{"name":"Örnek","channel":"email","value":"a@example.invalid"}]'::jsonb) <> 'pending'
    then raise exception 'submit_idempotency'; end if;
  begin
    perform odak.create_reservation(gen_random_uuid(), 'toplanti', d, '23:30', 60, 6);
    raise exception 'pending_did_not_block';
  exception when exclusion_violation then null;
  end;
  if odak.change_status(r.reservation_id, 'confirmed') <> 'confirmed' then raise exception 'confirm'; end if;
  if odak.change_status(r.reservation_id, 'cancelled') <> 'cancelled' then raise exception 'cancel'; end if;
  select * into again from odak.create_reservation(gen_random_uuid(), 'toplanti', d, '23:30', 120, 1);
  if again.place_code <> 'T-01' then raise exception 'cancel_did_not_release'; end if;

  update odak.reservations set created_at = now() - interval '20 minutes',
    hold_until = now() - interval '5 minutes' where id = again.reservation_id;
  k := gen_random_uuid();
  select * into r from odak.create_reservation(k, 'toplanti', d, '23:30', 120, 1);
  if r.place_code <> 'T-01' then raise exception 'expired_hold_did_not_release'; end if;
  if not exists (select 1 from odak.reservation_events where reservation_id = again.reservation_id
      and from_status = 'held' and to_status = 'expired') then raise exception 'expiry_event'; end if;
  perform odak.submit_reservation(r.reservation_id, k, '[{"name":"Örnek","channel":"email","value":"a@example.invalid"}]'::jsonb);
  update odak.reservations set created_at = now() - interval '30 minutes',
    submitted_at = now() - interval '25 minutes', hold_until = now() - interval '5 minutes'
    where id = r.reservation_id;
  if odak.change_status(r.reservation_id, 'confirmed') <> 'expired' then raise exception 'expired_confirmed'; end if;
  perform odak.create_reservation(gen_random_uuid(), 'toplanti', d, '23:30', 120, 1);

  begin
    insert into odak.places(area_id,code,capacity) values (2147483647,'FK-TEST',1);
    raise exception 'fk_accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into odak.places(area_id,code,capacity) select id,'CAP-TEST',0 from odak.areas limit 1;
    raise exception 'check_accepted';
  exception when check_violation then null;
  end;
end
$$;

-- Supabase rollerinin tablo ve fonksiyon yetkilerini sınırlandır.
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  if not exists (select 1 from odak.reservation_contacts) then raise exception 'admin_read_denied'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  if exists (select 1 from odak.reservation_contacts) or exists (select 1 from odak.reservations)
    then raise exception 'visitor_read_allowed'; end if;
  if has_table_privilege(current_user, 'odak.reservations', 'INSERT,UPDATE,DELETE')
     or has_function_privilege(current_user, 'odak.create_reservation(uuid,text,date,time,integer,integer)', 'EXECUTE')
    then raise exception 'visitor_write_allowed'; end if;
end
$$;
reset role;
do $$
begin
  if has_schema_privilege('anon', 'odak', 'USAGE') or
     has_table_privilege('odak_booking_writer', 'odak.reservation_contacts', 'SELECT')
    then raise exception 'unexpected_data_access'; end if;
end
$$;

rollback;
