create or replace function public.has_module_permission(
  requested_module text,
  requested_action text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_role text;
  access_level text;
begin
  if requested_action not in ('read', 'write') or (select auth.uid()) is null then
    return false;
  end if;

  select profile.role
  into v_user_role
  from public.profiles as profile
  where profile.id = (select auth.uid());

  if v_user_role is null then
    return false;
  end if;
  if v_user_role = 'owner' then
    return true;
  end if;

  select user_override.access_level
  into access_level
  from public.user_permission_overrides as user_override
  where user_override.user_id = (select auth.uid())
    and user_override.module_key = requested_module;

  if not found then
    select role_permission.access_level
    into access_level
    from public.role_permissions as role_permission
    where role_permission.role = v_user_role
      and role_permission.module_key = requested_module;
  end if;

  return case requested_action
    when 'read' then access_level in ('read', 'write')
    when 'write' then access_level = 'write'
    else false
  end;
end;
$$;
revoke all on function public.has_module_permission(text, text) from public, anon;
grant execute on function public.has_module_permission(text, text) to authenticated;

create or replace function public.current_module_permissions()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_role text;
  module_permissions jsonb;
begin
  select profile.role
  into v_user_role
  from public.profiles as profile
  where profile.id = (select auth.uid());

  if v_user_role is null then
    raise exception 'An authenticated profile is required';
  end if;

  select pg_catalog.jsonb_object_agg(
    role_permission.module_key,
    pg_catalog.jsonb_build_object(
      'read', public.has_module_permission(role_permission.module_key, 'read'),
      'write', public.has_module_permission(role_permission.module_key, 'write')
    )
  )
  into module_permissions
  from public.role_permissions as role_permission
  where role_permission.role = v_user_role;

  return pg_catalog.jsonb_build_object(
    'role', v_user_role,
    'modules', coalesce(module_permissions, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.current_module_permissions() from public, anon;
grant execute on function public.current_module_permissions() to authenticated;
