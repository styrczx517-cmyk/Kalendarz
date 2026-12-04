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
  if not coalesce(public.is_app_admin(), false) then
    raise exception 'Only application administrators can view profile email addresses';
  end if;

  return query
  select
    p.id,
    p.display_name,
    p.role,
    p.created_at,
    p.avatar_url,
    u.email::text
  from public.profiles as p
  join auth.users as u on u.id = p.id
  order by p.created_at desc;
end;
$$;

revoke all on function public.admin_list_profiles() from public, anon;
grant execute on function public.admin_list_profiles() to authenticated;
