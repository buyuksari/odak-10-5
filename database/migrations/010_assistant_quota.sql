begin;

create table odak.assistant_quota (
  scope text not null,
  subject text not null,
  window_start timestamptz not null,
  amount integer not null check (amount > 0),
  primary key (scope, subject, window_start)
);
create index assistant_quota_window on odak.assistant_quota (window_start);
alter table odak.assistant_quota enable row level security;
revoke all on odak.assistant_quota from public;

create function odak.reserve_assistant_quota(
  p_ip text, p_session text, p_tokens integer, p_ip_limit integer, p_session_limit integer,
  p_day_calls integer, p_day_tokens integer, p_minute_tokens integer
) returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare
  instant timestamptz := clock_timestamp();
  minute_start timestamptz := date_trunc('minute', instant);
  day_start timestamptz := date_trunc('day', instant, 'UTC');
begin
  if p_ip is null or p_ip !~ '^[a-f0-9]{64}$' or p_session is null or p_session !~ '^[a-f0-9]{64}$'
    or p_tokens is null or p_tokens not between 1 and 4500
    or p_ip_limit is null or p_ip_limit not between 1 and 5
    or p_session_limit is null or p_session_limit not between 1 and 12
    or p_day_calls is null or p_day_calls not between 1 and 80
    or p_day_tokens is null or p_day_tokens not between 1 and 120000
    or p_minute_tokens is null or p_minute_tokens not between 1 and 4500 then
    raise exception using errcode='22023',message='invalid_assistant_quota';
  end if;

  perform pg_advisory_xact_lock(710204, 302);
  if exists (
    select 1 from (values
      ('ip',p_ip,minute_start,1,p_ip_limit), ('session-minute',p_session,minute_start,1,3),
      ('session-day',p_session,day_start,1,p_session_limit),
      ('project-day', 'shared',day_start,1,p_day_calls),
      ('token-day','shared',day_start,p_tokens,p_day_tokens),
      ('token-minute','shared',minute_start,p_tokens,p_minute_tokens)
    ) as b(scope,subject,window_start,cost,budget)
    left join odak.assistant_quota q using(scope,subject,window_start)
    where coalesce(q.amount,0)+b.cost>b.budget
  ) then return false; end if;
  insert into odak.assistant_quota as q
    values ('ip',p_ip,minute_start,1), ('session-minute',p_session,minute_start,1),
      ('session-day',p_session,day_start,1), ('project-day','shared',day_start,1),
      ('token-day','shared',day_start,p_tokens), ('token-minute','shared',minute_start,p_tokens)
    on conflict (scope,subject,window_start) do update set amount=q.amount+excluded.amount;
  delete from odak.assistant_quota where ctid in (
    select ctid from odak.assistant_quota where window_start < day_start - interval '1 day'
    order by window_start limit 25
  );
  return true;
end;
$$;
revoke all on function odak.reserve_assistant_quota(text,text,integer,integer,integer,integer,integer,integer) from public;
grant execute on function odak.reserve_assistant_quota(text,text,integer,integer,integer,integer,integer,integer) to odak_booking_writer;
commit;
