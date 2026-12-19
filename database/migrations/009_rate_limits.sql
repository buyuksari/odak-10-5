begin;

create table odak.rate_buckets (
  scope text not null,
  key_hash text not null,
  minute_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (scope, key_hash, minute_start)
);
create index rate_buckets_minute on odak.rate_buckets (minute_start);
alter table odak.rate_buckets enable row level security;
revoke all on odak.rate_buckets from public;

create function odak.consume_rate(p_scope text, p_key text)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare
  instant timestamptz := clock_timestamp();
  bucket timestamptz := date_trunc('minute', instant);
  budget integer := case p_scope when 'holds' then 6 when 'submit' then 12 when 'admin-auth' then 10 end;
  accepted integer;
begin
  if budget is null or p_key is null or p_key !~ '^[a-f0-9]{64}$' then
    raise exception using errcode='22023', message='invalid_rate_bucket';
  end if;
  insert into odak.rate_buckets as b (scope,key_hash,minute_start,hits)
    values (p_scope,p_key,bucket,1)
    on conflict (scope,key_hash,minute_start)
    do update set hits=b.hits+1 where b.hits<budget
    returning hits into accepted;
  if accepted is null then
    return greatest(1, ceil(extract(epoch from (bucket+interval '1 minute'-instant)))::integer);
  end if;
  delete from odak.rate_buckets where ctid in (
    select ctid from odak.rate_buckets where minute_start < bucket-interval '10 minutes'
    order by minute_start limit 10 for update skip locked
  );
  return 0;
end;
$$;
revoke all on function odak.consume_rate(text,text) from public;
grant execute on function odak.consume_rate(text,text) to odak_booking_writer,odak_admin_bridge;
commit;
