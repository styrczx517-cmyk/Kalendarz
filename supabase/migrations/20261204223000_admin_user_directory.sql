create or replace function public.admin_user_directory(
  search_query text default null,
  role_filter text default null,
  status_filter text default null,
  sort_by text default 'created_at',
  sort_desc boolean default true,
  page_size integer default 25,
  page_number integer default 1
)
returns table (
  id uuid,
  display_name text,
  role text,
  created_at timestamptz,
  avatar_url text,
  email text,
  last_sign_in_at timestamptz,
  account_status text,
  event_count bigint,
  task_count bigint,
  note_count bigint,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_app_admin(), false)
     or not coalesce(public.has_module_permission('user_management', 'read'), false) then
    raise exception 'User management access is required to view the user directory';
  end if;

  if role_filter is not null and role_filter not in ('owner', 'admin', 'moderator', 'user', 'guest') then
    raise exception 'Unsupported role filter';
  end if;
  if status_filter is not null and status_filter not in ('active', 'pending', 'blocked') then
    raise exception 'Unsupported account status filter';
  end if;
  if sort_by not in ('created_at', 'display_name', 'last_sign_in_at') then
    raise exception 'Unsupported user directory sort';
  end if;
  if page_size < 1 or page_size > 100 or page_number < 1 or page_number > 100000 then
    raise exception 'Invalid user directory pagination';
  end if;

  return query
  with directory as (
    select
      p.id,
      p.display_name,
      p.role,
      p.created_at,
      p.avatar_url,
      u.email::text as email,
      u.last_sign_in_at,
      case
        when u.banned_until > now() then 'blocked'
        when u.email_confirmed_at is null then 'pending'
        else 'active'
      end as account_status,
      (select count(*) from public.events as e where e.user_id = p.id) as event_count,
      (select count(*) from public.tasks as t where t.user_id = p.id) as task_count,
      (
        select count(*)
        from public.notes as n
        where n.user_id = p.id and n.deleted_at is null
      ) as note_count
    from public.profiles as p
    join auth.users as u on u.id = p.id
    where u.deleted_at is null
  ),
  filtered as (
    select directory.*
    from directory
    where (
      nullif(btrim(search_query), '') is null
      or directory.display_name ilike '%' || btrim(search_query) || '%'
      or directory.email ilike '%' || btrim(search_query) || '%'
      or directory.id::text ilike '%' || btrim(search_query) || '%'
    )
      and (role_filter is null or directory.role = role_filter)
      and (status_filter is null or directory.account_status = status_filter)
  )
  select
    filtered.id,
    filtered.display_name,
    filtered.role,
    filtered.created_at,
    filtered.avatar_url,
    filtered.email,
    filtered.last_sign_in_at,
    filtered.account_status,
    filtered.event_count,
    filtered.task_count,
    filtered.note_count,
    count(*) over () as total_count
  from filtered
  order by
    case when sort_by = 'created_at' and sort_desc then filtered.created_at end desc nulls last,
    case when sort_by = 'created_at' and not sort_desc then filtered.created_at end asc nulls last,
    case when sort_by = 'display_name' and sort_desc then filtered.display_name end desc nulls last,
    case when sort_by = 'display_name' and not sort_desc then filtered.display_name end asc nulls last,
    case when sort_by = 'last_sign_in_at' and sort_desc then filtered.last_sign_in_at end desc nulls last,
    case when sort_by = 'last_sign_in_at' and not sort_desc then filtered.last_sign_in_at end asc nulls last,
    filtered.created_at desc
  limit page_size
  offset (page_number - 1) * page_size;
end;
$$;

revoke all on function public.admin_user_directory(text, text, text, text, boolean, integer, integer) from public, anon;
grant execute on function public.admin_user_directory(text, text, text, text, boolean, integer, integer) to authenticated;
