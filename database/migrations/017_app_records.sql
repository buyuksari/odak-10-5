begin;

-- Mobil uygulamanın kafe siparişi ve dolap kayıtları. CRM bunları okuyup kendi tablolarına işler.
create table odak.app_records (
  idempotency_key text primary key check (length(idempotency_key) between 8 and 40),
  kind text not null check (kind in ('order', 'locker')),
  payload jsonb not null check (length(payload::text) <= 8000),
  created_at timestamptz not null default clock_timestamp()
);
create index app_records_created on odak.app_records (created_at desc);
alter table odak.app_records enable row level security;
revoke all on odak.app_records from public;

-- Aynı anahtar ikinci kez yazılmaz. Günlük tavan, herkese açık ucun tabloyu şişirmesini sınırlar.
create function odak.app_submit_record(p_key text, p_kind text, p_payload jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
begin
  if exists (select 1 from odak.app_records where idempotency_key = p_key) then
    return true;
  end if;
  if (select count(*) from odak.app_records
      where created_at > pg_catalog.clock_timestamp() - interval '1 day') >= 500 then
    return false;
  end if;
  insert into odak.app_records (idempotency_key, kind, payload) values (p_key, p_kind, p_payload)
  on conflict (idempotency_key) do nothing;
  return true;
end
$$;
revoke all on function odak.app_submit_record(text, text, jsonb) from public;
grant execute on function odak.app_submit_record(text, text, jsonb) to odak_booking_writer;

create function odak.crm_list_app_records()
returns jsonb language sql stable security definer set search_path = pg_catalog
as $$
  select coalesce(jsonb_agg(x.payload order by x.created_at), '[]'::jsonb)
  from (select payload, created_at from odak.app_records order by created_at desc limit 500) x
$$;
revoke all on function odak.crm_list_app_records() from public;
grant execute on function odak.crm_list_app_records() to odak_admin_bridge;

commit;
