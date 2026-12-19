begin;

create table odak.assistant_gemini_usage (
  id uuid primary key,
  started_at timestamptz not null,
  tokens integer not null check (tokens between 0 and 250000),
  settled boolean not null default false
);
create index assistant_gemini_usage_started on odak.assistant_gemini_usage(started_at);
alter table odak.assistant_gemini_usage enable row level security;
revoke all on odak.assistant_gemini_usage from public;

create table odak.assistant_gemini_pause (
  singleton boolean primary key check (singleton),
  until_at timestamptz not null,
  reason text not null check (reason in ('gemini_minute','gemini_day','gemini_tokens','gemini_quota'))
);
alter table odak.assistant_gemini_pause enable row level security;
revoke all on odak.assistant_gemini_pause from public;

create function odak.assistant_gemini_budget(
  p_id uuid, p_tokens integer, p_minute_count integer, p_day_count integer, p_minute_tokens integer, p_day_tokens integer
) returns table(reason text, seconds integer)
language plpgsql security definer set search_path=pg_catalog as $$
declare
  instant timestamptz := clock_timestamp();
  minute_start timestamptz := instant-interval '1 minute';
  day_start timestamptz := instant-interval '24 hours';
  quota record;
begin
  if p_id is null or coalesce(p_tokens,0) not between 1 and 250000
    or coalesce(p_minute_count,0) not between 1 and 15 or coalesce(p_day_count,0) not between 1 and 500
    or coalesce(p_minute_tokens,0) not between 1 and 250000 or coalesce(p_day_tokens,0) not between 1 and 10000000 then
    raise exception using errcode='22023', message='invalid_assistant_usage';
  end if;
  perform pg_advisory_xact_lock(710204, 306);
  return query select p.reason,greatest(1,ceil(extract(epoch from p.until_at-instant))::integer)
    from odak.assistant_gemini_pause p where p.until_at>instant;
  if found then return; end if;
  select count(*) as daily_count,coalesce(sum(tokens),0) as daily_tokens,min(started_at) as first_day,
    count(*) filter (where started_at>minute_start) as minute_count,
    coalesce(sum(tokens) filter (where started_at>minute_start),0) as minute_tokens,
    min(started_at) filter (where started_at>minute_start) as first_minute
  into quota from odak.assistant_gemini_usage where started_at>day_start;
  if quota.daily_count>=p_day_count or quota.daily_tokens+p_tokens>p_day_tokens then
    return query select case when quota.daily_count>=p_day_count then 'local_model_day' else 'local_tokens_day' end,
      greatest(1,ceil(extract(epoch from (quota.first_day+interval '24 hours'-instant)))::integer);
    return;
  end if;
  if quota.minute_count>=p_minute_count or quota.minute_tokens+p_tokens>p_minute_tokens then
    return query select case when quota.minute_count>=p_minute_count then 'local_model_minute' else 'local_tokens_minute' end,
      greatest(1,ceil(extract(epoch from (quota.first_minute+interval '1 minute'-instant)))::integer);
    return;
  end if;
  insert into odak.assistant_gemini_usage(id,started_at,tokens) values (p_id,instant,p_tokens);
  delete from odak.assistant_gemini_usage where started_at<instant-interval '48 hours';
end;
$$;

create function odak.assistant_gemini_finish(p_id uuid, p_tokens integer, p_reason text, p_seconds integer)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not exists(select 1 from odak.assistant_gemini_usage where id=p_id) then return; end if;
  perform pg_advisory_xact_lock(710204, 306);
  if p_tokens between 1 and 250000 then
    update odak.assistant_gemini_usage set tokens=p_tokens,settled=true where id=p_id and not settled;
  end if;
  if p_reason in ('gemini_minute','gemini_day','gemini_tokens','gemini_quota') and p_seconds between 1 and 86400 then
    insert into odak.assistant_gemini_pause as p values (true,clock_timestamp()+make_interval(secs=>p_seconds),p_reason)
      on conflict(singleton) do update set until_at=excluded.until_at,reason=excluded.reason
      where excluded.until_at>p.until_at;
  end if;
end;
$$;
revoke all on function odak.assistant_gemini_budget(uuid,integer,integer,integer,integer,integer),
  odak.assistant_gemini_finish(uuid,integer,text,integer) from public;
grant execute on function odak.assistant_gemini_budget(uuid,integer,integer,integer,integer,integer),
  odak.assistant_gemini_finish(uuid,integer,text,integer) to odak_booking_writer;
commit;
