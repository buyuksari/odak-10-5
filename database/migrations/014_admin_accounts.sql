begin;

create function odak.admin_member_active(p_user uuid)
returns boolean language sql security definer set search_path=pg_catalog
as $$
  select exists(select 1 from odak.admin_memberships where user_id=p_user and active)
$$;

create function odak.admin_accounts(p_actor uuid, p_action text, p_target uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path=pg_catalog
as $$
begin
  if p_action <> 'list' then
    perform pg_advisory_xact_lock(105, 14);
  end if;
  if not odak.admin_member_active(p_actor) then
    raise exception using errcode='42501', message='admin_required';
  end if;
  if p_action = 'list' then
    return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.user_id, 'email', u.email, 'active', m.active) order by u.email), '[]'::jsonb)
      from odak.admin_memberships m join auth.users u on u.id=m.user_id);
  elsif p_action = 'add' then
    insert into odak.admin_memberships(user_id, active) values (p_target, true);
    insert into odak.admin_events(actor_id,action,target) values (p_actor,'admin_added',p_target::text);
  elsif p_action = 'set_active' and p_target <> p_actor and p_active is not null then
    update odak.admin_memberships set active=p_active where user_id=p_target;
    if not found then return null; end if;
    if not p_active then
      delete from odak.admin_sessions where user_id=p_target;
    end if;
    insert into odak.admin_events(actor_id,action,target)
      values (p_actor,case when p_active then 'admin_activated' else 'admin_deactivated' end,p_target::text);
  else
    raise exception using errcode='22023', message='invalid_admin_action';
  end if;
  return jsonb_build_object('ok',true);
end
$$;

revoke all on function odak.admin_member_active(uuid), odak.admin_accounts(uuid,text,uuid,boolean) from public, anon, authenticated;
grant execute on function odak.admin_member_active(uuid), odak.admin_accounts(uuid,text,uuid,boolean) to odak_admin_bridge;
commit;
