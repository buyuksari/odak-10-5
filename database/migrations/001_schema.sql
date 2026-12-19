begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema odak;
set local search_path = odak, extensions, pg_catalog;

create type odak.reservation_status as enum ('held', 'pending', 'confirmed', 'cancelled', 'expired');

create table odak.areas (
  id integer generated always as identity primary key,
  code text not null unique check (code ~ '^[a-z][a-z0-9_-]{0,31}$'),
  name text not null check (length(btrim(name)) between 1 and 100),
  floor_number smallint not null,
  active boolean not null default true
);

create table odak.places (
  id integer generated always as identity primary key,
  area_id integer not null references odak.areas(id),
  code text not null unique check (length(btrim(code)) between 1 and 32),
  capacity smallint not null check (capacity between 1 and 12),
  active boolean not null default true
);
create index places_assignment_idx on odak.places(area_id, capacity, code) where active;

create table odak.reservation_settings (
  singleton boolean primary key default true check (singleton),
  checkout_minutes integer not null default 15 check (checkout_minutes between 1 and 60),
  approval_minutes integer not null default 120 check (approval_minutes between 1 and 10080)
);
insert into odak.reservation_settings default values;

create table odak.reservations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  place_id integer not null references odak.places(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  party_size smallint not null check (party_size between 1 and 12),
  status odak.reservation_status not null default 'held',
  created_at timestamptz not null default clock_timestamp(),
  hold_until timestamptz not null,
  submitted_at timestamptz,
  check (submitted_at is null or (submitted_at >= created_at and submitted_at < hold_until)),
  check (status <> 'held' or submitted_at is null),
  check (status not in ('pending', 'confirmed') or submitted_at is not null),
  check (isfinite(starts_at) and isfinite(ends_at)),
  check (starts_at > created_at and hold_until > created_at and hold_until <= starts_at),
  check (ends_at - starts_at between interval '30 minutes' and interval '8 hours'
         and mod(extract(epoch from (ends_at - starts_at)), 1800) = 0),
  exclude using gist (place_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
    where (status in ('held', 'pending', 'confirmed'))
);
create index reservations_start_idx on odak.reservations(starts_at);
create index reservations_expiry_idx on odak.reservations(hold_until) where status in ('held', 'pending');

create table odak.reservation_contacts (
  reservation_id uuid primary key references odak.reservations(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) between 1 and 100),
  channel text not null check (channel in ('email', 'phone')),
  contact_value text not null check (
    (channel = 'email' and length(contact_value) <= 254 and
      contact_value ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
    or (channel = 'phone' and contact_value ~ '^[+]?[0-9]{7,15}$')
  )
);

create table odak.admin_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true
);

create table odak.reservation_events (
  id bigint generated always as identity primary key,
  reservation_id uuid not null references odak.reservations(id) on delete cascade,
  from_status odak.reservation_status,
  to_status odak.reservation_status not null,
  actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default clock_timestamp()
);
create index reservation_events_history_idx on odak.reservation_events(reservation_id, id);
commit;
