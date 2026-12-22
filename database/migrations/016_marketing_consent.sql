begin;

-- Rezervasyon formundaki isteğe bağlı kampanya izni. Boş değer "izin verilmedi" demektir.
alter table odak.reservation_contacts
  add column marketing_consent_at timestamptz,
  add column marketing_consent_version text check (char_length(marketing_consent_version) <= 40);

-- Yalnız rezervasyonu gönderen (istek anahtarını bilen) sunucu yazabilir; ilk kayıt değişmez.
create function odak.record_marketing_consent(p_id uuid, p_request uuid, p_version text)
returns void language sql security definer set search_path = pg_catalog
as $$
  update odak.reservation_contacts c
    set marketing_consent_at = pg_catalog.clock_timestamp(), marketing_consent_version = p_version
    from odak.reservations r
    where r.id = c.reservation_id and r.id = p_id and r.request_id = p_request
      and r.status = 'pending' and c.marketing_consent_at is null
$$;

revoke all on function odak.record_marketing_consent(uuid, uuid, text) from public;
grant execute on function odak.record_marketing_consent(uuid, uuid, text) to odak_booking_writer;

-- CRM listesi izin zamanını da taşır (yetkiler 015'teki gibi kalır).
create or replace function odak.crm_list_reservations(p_days_back integer default 30, p_days_ahead integer default 60)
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
      coalesce(c.contact_value, '') as contact_value,
      c.marketing_consent_at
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

commit;
