create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and auth.uid() is not null
     and not public.is_app_admin() then
    raise exception 'Only application administrators can change profile roles';
  end if;
  return new;
end;
$$;
