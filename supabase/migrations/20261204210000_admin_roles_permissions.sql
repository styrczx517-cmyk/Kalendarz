drop trigger if exists profiles_prevent_last_admin_demotion on public.profiles;
drop function if exists public.prevent_last_admin_demotion();

alter table public.profiles
  drop constraint if exists profiles_role_check;

update public.profiles as profile
set role = case
  when lower(auth_user.email) = 'styrczxpro@gmail.com' then 'owner'
  when profile.role = 'admin' then 'admin'
  else 'user'
end
from auth.users as auth_user
where auth_user.id = profile.id;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'moderator', 'user', 'guest'));

do $$
begin
  if not exists (
    select 1
    from public.profiles as profile
    join auth.users as auth_user on auth_user.id = profile.id
    where lower(auth_user.email) = 'styrczxpro@gmail.com'
      and profile.role = 'owner'
  ) then
    raise exception 'The confirmed application owner account styrczxpro@gmail.com was not found';
  end if;
end;
$$;

create or replace function public.is_app_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'owner'
  );
$$;
revoke all on function public.is_app_owner() from public, anon;
grant execute on function public.is_app_owner() to authenticated;

create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create table public.role_permissions (
  role text not null check (role in ('owner', 'admin', 'moderator', 'user', 'guest')),
  module_key text not null check (module_key in (
    'calendar', 'events', 'tasks', 'notes', 'journal', 'countdowns',
    'notifications', 'attachments', 'analytics', 'settings',
    'user_management', 'backups', 'habits', 'mood', 'projects', 'time_tracking'
  )),
  access_level text not null check (access_level in ('none', 'read', 'write')),
  primary key (role, module_key)
);

insert into public.role_permissions (role, module_key, access_level)
select roles.role, modules.module_key,
  case
    when roles.role in ('owner', 'admin') then 'write'
    when roles.role = 'moderator' and modules.module_key = 'analytics' then 'read'
    when roles.role = 'user' and modules.module_key in (
      'calendar', 'events', 'tasks', 'notes', 'journal', 'countdowns',
      'notifications', 'attachments', 'settings', 'habits', 'mood',
      'projects', 'time_tracking'
    ) then 'write'
    when roles.role = 'user' and modules.module_key = 'analytics' then 'read'
    when roles.role = 'guest' and modules.module_key in ('calendar', 'events') then 'read'
    else 'none'
  end
from (values ('owner'), ('admin'), ('moderator'), ('user'), ('guest')) as roles(role)
cross join (values
  ('calendar'), ('events'), ('tasks'), ('notes'), ('journal'), ('countdowns'),
  ('notifications'), ('attachments'), ('analytics'), ('settings'),
  ('user_management'), ('backups'), ('habits'), ('mood'), ('projects'), ('time_tracking')
) as modules(module_key);

create table public.user_permission_overrides (
  user_id uuid not null references auth.users(id) on delete cascade,
  module_key text not null check (module_key in (
    'calendar', 'events', 'tasks', 'notes', 'journal', 'countdowns',
    'notifications', 'attachments', 'analytics', 'settings',
    'user_management', 'backups', 'habits', 'mood', 'projects', 'time_tracking'
  )),
  access_level text not null check (access_level in ('none', 'read', 'write')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, module_key)
);

alter table public.role_permissions enable row level security;
alter table public.user_permission_overrides enable row level security;

create policy "Authenticated users can read role permissions"
  on public.role_permissions for select to authenticated
  using (true);
create policy "Owners can manage role permissions"
  on public.role_permissions for all to authenticated
  using (public.is_app_owner())
  with check (public.is_app_owner());

create policy "Users and administrators can read permission overrides"
  on public.user_permission_overrides for select to authenticated
  using (user_id = (select auth.uid()) or public.is_app_admin());

revoke all on public.role_permissions, public.user_permission_overrides from anon, public;
revoke all on public.role_permissions, public.user_permission_overrides from authenticated;
grant select on public.role_permissions, public.user_permission_overrides to authenticated;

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
  current_role text;
  access_level text;
begin
  if requested_action not in ('read', 'write') or (select auth.uid()) is null then
    return false;
  end if;

  select profile.role
  into current_role
  from public.profiles as profile
  where profile.id = (select auth.uid());

  if current_role is null then
    return false;
  end if;
  if current_role = 'owner' then
    return true;
  end if;

  select permission.access_level
  into access_level
  from public.user_permission_overrides as permission
  where permission.user_id = (select auth.uid())
    and permission.module_key = requested_module;

  if not found then
    select permission.access_level
    into access_level
    from public.role_permissions as permission
    where permission.role = current_role
      and permission.module_key = requested_module;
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
  current_role text;
  module_permissions jsonb;
begin
  select profile.role
  into current_role
  from public.profiles as profile
  where profile.id = (select auth.uid());

  if current_role is null then
    raise exception 'An authenticated profile is required';
  end if;

  select pg_catalog.jsonb_object_agg(
    permission.module_key,
    pg_catalog.jsonb_build_object(
      'read', public.has_module_permission(permission.module_key, 'read'),
      'write', public.has_module_permission(permission.module_key, 'write')
    )
  )
  into module_permissions
  from public.role_permissions as permission
  where permission.role = current_role;

  return pg_catalog.jsonb_build_object(
    'role', current_role,
    'modules', coalesce(module_permissions, '{}'::jsonb)
  );
end;
$$;
revoke all on function public.current_module_permissions() from public, anon;
grant execute on function public.current_module_permissions() to authenticated;

create or replace function public.admin_list_profiles()
returns table (
  id uuid,
  display_name text,
  role text,
  created_at timestamptz,
  avatar_url text,
  email text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_app_admin(), false)
     or not coalesce(public.has_module_permission('user_management', 'read'), false) then
    raise exception 'User management access is required to view profile email addresses';
  end if;

  return query
  select
    profile.id,
    profile.display_name,
    profile.role,
    profile.created_at,
    profile.avatar_url,
    auth_user.email::text
  from public.profiles as profile
  join auth.users as auth_user on auth_user.id = profile.id
  where auth_user.deleted_at is null
  order by profile.created_at desc;
end;
$$;
revoke all on function public.admin_list_profiles() from public, anon;
grant execute on function public.admin_list_profiles() to authenticated;

drop policy if exists "Application admins can read profiles" on public.profiles;
create policy "Application admins can read profiles"
  on public.profiles for select to authenticated
  using (
    public.is_app_admin()
    and public.has_module_permission('user_management', 'read')
  );
drop policy if exists "Application admins can update profiles" on public.profiles;
create policy "Application admins can update profiles"
  on public.profiles for update to authenticated
  using (
    public.is_app_admin()
    and public.has_module_permission('user_management', 'write')
  )
  with check (
    public.is_app_admin()
    and public.has_module_permission('user_management', 'write')
  );

drop policy "Users and administrators can read permission overrides" on public.user_permission_overrides;
create policy "Users and administrators can read permission overrides"
  on public.user_permission_overrides for select to authenticated
  using (
    user_id = (select auth.uid())
    or (public.is_app_admin() and public.has_module_permission('user_management', 'read'))
  );

create or replace function public.admin_set_user_permission_overrides(
  target_user_id uuid,
  permission_overrides jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_role text;
  permission record;
  requested_level text;
begin
  if not coalesce(public.is_app_admin(), false)
     or not coalesce(public.has_module_permission('user_management', 'write'), false) then
    raise exception 'Only application administrators can manage permission overrides';
  end if;
  if target_user_id is null
     or permission_overrides is null
     or pg_catalog.jsonb_typeof(permission_overrides) <> 'object' then
    raise exception 'A target user and a JSON object of permission overrides are required';
  end if;

  select profile.role into target_role
  from public.profiles as profile
  where profile.id = target_user_id;

  if target_role is null then
    raise exception 'Target user profile was not found';
  end if;
  if target_role = 'owner' then
    raise exception 'The OWNER role always has full access and cannot be overridden';
  end if;

  for permission in
    select key, value from pg_catalog.jsonb_each(permission_overrides)
  loop
    if not exists (
      select 1
      from public.role_permissions as role_permission
      where role_permission.module_key = permission.key
    ) then
      raise exception 'Unsupported permission module: %', permission.key;
    end if;

    if permission.value = 'null'::jsonb then
      delete from public.user_permission_overrides
      where user_id = target_user_id and module_key = permission.key;
      continue;
    end if;

    if pg_catalog.jsonb_typeof(permission.value) <> 'string' then
      raise exception 'Permission values must be none, read, write, or null';
    end if;
    requested_level := permission.value #>> '{}';
    if requested_level not in ('none', 'read', 'write') then
      raise exception 'Permission values must be none, read, write, or null';
    end if;

    insert into public.user_permission_overrides (user_id, module_key, access_level, updated_by, updated_at)
    values (target_user_id, permission.key, requested_level, (select auth.uid()), now())
    on conflict (user_id, module_key) do update
      set access_level = excluded.access_level,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at;
  end loop;
end;
$$;
revoke all on function public.admin_set_user_permission_overrides(uuid, jsonb) from public, anon;
grant execute on function public.admin_set_user_permission_overrides(uuid, jsonb) to authenticated;

create or replace function public.admin_set_role_permissions(permission_matrix jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  role_entry record;
  permission record;
  requested_level text;
begin
  if not coalesce(public.is_app_owner(), false) then
    raise exception 'Only the application owner can change default role permissions';
  end if;
  if permission_matrix is null or pg_catalog.jsonb_typeof(permission_matrix) <> 'object' then
    raise exception 'A JSON object of role permissions is required';
  end if;

  for role_entry in
    select key, value from pg_catalog.jsonb_each(permission_matrix)
  loop
    if role_entry.key = 'owner' then
      raise exception 'The OWNER role always has full access and cannot be restricted';
    end if;
    if role_entry.key not in ('admin', 'moderator', 'user', 'guest')
       or pg_catalog.jsonb_typeof(role_entry.value) <> 'object' then
      raise exception 'Unsupported role permission entry';
    end if;

    for permission in
      select key, value from pg_catalog.jsonb_each(role_entry.value)
    loop
      if not exists (
        select 1
        from public.role_permissions as role_permission
        where role_permission.role = role_entry.key
          and role_permission.module_key = permission.key
      ) then
        raise exception 'Unsupported permission module for role %: %', role_entry.key, permission.key;
      end if;
      if pg_catalog.jsonb_typeof(permission.value) <> 'string' then
        raise exception 'Permission values must be none, read, or write';
      end if;
      requested_level := permission.value #>> '{}';
      if requested_level not in ('none', 'read', 'write') then
        raise exception 'Permission values must be none, read, or write';
      end if;

      update public.role_permissions
      set access_level = requested_level
      where role = role_entry.key
        and module_key = permission.key;
    end loop;
  end loop;
end;
$$;
revoke all on function public.admin_set_role_permissions(jsonb) from public, anon;
grant execute on function public.admin_set_role_permissions(jsonb) to authenticated;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    if not public.is_app_admin()
       or not public.has_module_permission('user_management', 'write') then
      raise exception 'Only application administrators can change profile roles';
    end if;
    if (old.role = 'owner' or new.role = 'owner')
       and not public.is_app_owner() then
      raise exception 'Only an application owner can assign or remove the owner role';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.prevent_last_owner_demotion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and new.role <> 'owner' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('public.profiles:last-owner-guard', 0)
    );

    if not exists (
      select 1
      from public.profiles as other_owner
      where other_owner.role = 'owner'
        and other_owner.id <> old.id
    ) then
      raise exception 'Cannot remove the last application owner';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_last_owner_demotion() from public, anon, authenticated;
revoke all on function public.prevent_profile_role_change() from public, anon;

drop trigger if exists profiles_prevent_last_admin_demotion on public.profiles;
drop trigger if exists profiles_prevent_last_owner_demotion on public.profiles;
create trigger profiles_prevent_last_owner_demotion
  before update of role on public.profiles
  for each row execute procedure public.prevent_last_owner_demotion();

create or replace function public.create_user_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_calendar uuid;
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    case
      when lower(coalesce(new.email, '')) = 'styrczxpro@gmail.com' then 'owner'
      else 'user'
    end
  );

  insert into public.user_settings (user_id) values (new.id);
  insert into public.calendars (owner_id, name, is_shared)
  values (new.id, 'Mój kalendarz', false)
  returning id into new_calendar;
  insert into public.calendar_members (calendar_id, user_id, role)
  values (new_calendar, new.id, 'OWNER');
  return new;
end;
$$;

do $$
declare
  module_policy record;
begin
  for module_policy in
    select * from (values
      ('calendars', 'calendar'), ('calendar_members', 'calendar'),
      ('calendar_invitations', 'calendar'), ('event_categories', 'calendar'),
      ('events', 'events'), ('date_highlights', 'events'),
      ('note_folders', 'notes'), ('notes', 'notes'), ('note_versions', 'notes'),
      ('tasks', 'tasks'), ('task_subtasks', 'tasks'),
      ('journal_entries', 'journal'), ('countdowns', 'countdowns'),
      ('attachments', 'attachments'), ('reminders', 'notifications'),
      ('push_subscriptions', 'notifications'), ('user_settings', 'settings'),
      ('backups', 'backups'), ('habits', 'habits'), ('habit_logs', 'habits'),
      ('mood_entries', 'mood'), ('projects', 'projects'),
      ('project_milestones', 'projects'), ('time_sessions', 'time_tracking')
    ) as modules(table_name, module_key)
  loop
    execute pg_catalog.format(
      'create policy %I on public.%I as restrictive for select to authenticated using (public.has_module_permission(%L, %L))',
      'module_access_' || module_policy.table_name || '_select',
      module_policy.table_name,
      module_policy.module_key,
      'read'
    );
    execute pg_catalog.format(
      'create policy %I on public.%I as restrictive for insert to authenticated with check (public.has_module_permission(%L, %L))',
      'module_access_' || module_policy.table_name || '_insert',
      module_policy.table_name,
      module_policy.module_key,
      'write'
    );
    execute pg_catalog.format(
      'create policy %I on public.%I as restrictive for update to authenticated using (public.has_module_permission(%L, %L)) with check (public.has_module_permission(%L, %L))',
      'module_access_' || module_policy.table_name || '_update',
      module_policy.table_name,
      module_policy.module_key,
      'write',
      module_policy.module_key,
      'write'
    );
    execute pg_catalog.format(
      'create policy %I on public.%I as restrictive for delete to authenticated using (public.has_module_permission(%L, %L))',
      'module_access_' || module_policy.table_name || '_delete',
      module_policy.table_name,
      module_policy.module_key,
      'write'
    );
  end loop;
end;
$$;
