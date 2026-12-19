begin;
do $$
begin
  if not exists (select 1 from pg_roles where rolname='odak_mail_worker') then
    create role odak_mail_worker nologin;
  end if;
end
$$;

create table odak.notification_outbox (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references odak.reservations(id) on delete cascade,
  kind text not null check (kind in ('pending','confirmed','cancelled','expired')),
  audience text not null check (audience in ('business','visitor')),
  state text not null default 'queued' check (state in ('queued','processing','sent','failed','review','skipped')),
  queued_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(reservation_id,kind,audience)
);
create index notification_queue_idx on odak.notification_outbox(id) where state='queued';
alter table odak.notification_outbox enable row level security;
revoke all on table odak.notification_outbox from public, anon, authenticated, odak_booking_writer, odak_admin_bridge;

create function odak.notification_recipient(p_reservation uuid)
returns text language sql stable set search_path=pg_catalog as $$
  select coalesce(
    (select case when p.channel='email' then p.identity_value else p.alternate_identity end
       from odak.reservation_participants p where p.reservation_id=p_reservation and p.position=1),
    (select contact_value from odak.reservation_contacts c where c.reservation_id=p_reservation and c.channel='email')
  )
$$;

create function odak.queue_reservation_notification()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.to_status not in ('pending','confirmed','cancelled','expired')
    or not exists(select 1 from odak.reservations where id=new.reservation_id and submitted_at is not null)
    or (new.to_status in ('cancelled','expired') and new.from_status='held') then return null; end if;
  if new.to_status='pending' then
    insert into odak.notification_outbox(reservation_id,kind,audience)
      values(new.reservation_id,'pending','business') on conflict do nothing;
  end if;
  if odak.notification_recipient(new.reservation_id) is not null then
    insert into odak.notification_outbox(reservation_id,kind,audience)
      values(new.reservation_id,new.to_status::text,'visitor') on conflict do nothing;
  end if;
  return null;
end
$$;
create constraint trigger queue_reservation_notification
  after insert on odak.reservation_events deferrable initially deferred
  for each row execute function odak.queue_reservation_notification();

-- Durum sorgulamasını beklemeden süresi dolan gönderilmiş talepleri olay geçmişine taşır.
create function odak.expire_notification_reservations()
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare
  v_area integer;
  v_count integer := 0;
  v_changed integer;
begin
  for v_area in
    select a.id from odak.areas a where exists(
      select 1 from odak.reservations r join odak.places p on r.place_id=p.id
      where p.area_id=a.id and r.status='pending' and r.hold_until<=clock_timestamp())
    order by a.id for update of a skip locked
  loop
    with expired as (
      update odak.reservations r set status='expired' from odak.places p
      where p.id=r.place_id and p.area_id=v_area and r.status='pending' and r.hold_until<=clock_timestamp()
      returning r.id
    )
    insert into odak.reservation_events(reservation_id,from_status,to_status)
      select id,'pending','expired' from expired;
    get diagnostics v_changed = row_count;
    v_count := v_count + v_changed;
  end loop;
  return v_count;
end
$$;

create function odak.claim_notifications(p_business boolean, p_limit integer)
returns table(id bigint, reservation_id uuid, kind text, audience text, recipient text,
  area text, starts_at timestamptz, ends_at timestamptz, party_size smallint)
language sql security definer set search_path=pg_catalog as $$
  with candidates as (
    select q.id from odak.notification_outbox q
    where q.state='queued' and (q.audience='visitor' or p_business)
      and not exists(select 1 from odak.notification_outbox previous
        where previous.reservation_id=q.reservation_id and previous.audience=q.audience
          and previous.id<q.id and previous.state in ('queued','processing'))
    order by q.id for update of q skip locked limit (least(greatest(p_limit,1),25))
  ), claimed as (
    update odak.notification_outbox q set state='processing',updated_at=clock_timestamp()
    from candidates c where c.id=q.id returning q.*
  )
  select c.id,c.reservation_id,c.kind,c.audience,
    case when c.audience='visitor' then odak.notification_recipient(c.reservation_id) end,
    a.name,r.starts_at,r.ends_at,r.party_size
  from claimed c join odak.reservations r on r.id=c.reservation_id
  join odak.places p on p.id=r.place_id join odak.areas a on a.id=p.area_id
  order by c.id
$$;

create function odak.finish_notification(p_id bigint,p_state text)
returns void language sql security definer set search_path=pg_catalog as $$
  update odak.notification_outbox set state=p_state,updated_at=clock_timestamp()
  where id=p_id and state='processing' and p_state in ('sent','failed','review','skipped')
$$;

revoke all on function odak.notification_recipient(uuid),odak.queue_reservation_notification(),
  odak.expire_notification_reservations(),odak.claim_notifications(boolean,integer),odak.finish_notification(bigint,text)
  from public,anon,authenticated;
grant usage on schema odak to odak_mail_worker;
grant execute on function odak.expire_notification_reservations(),odak.claim_notifications(boolean,integer),
  odak.finish_notification(bigint,text) to odak_mail_worker;
commit;
