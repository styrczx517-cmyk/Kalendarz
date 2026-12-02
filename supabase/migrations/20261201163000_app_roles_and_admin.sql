alter table public.profiles
  add column if not exists role text not null default 'user'
  check (role in ('user', 'admin'));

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
      and role = 'admin'
  );
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
     and current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not public.is_app_admin() then
    raise exception 'Only application administrators can change profile roles';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_role_immutable on public.profiles;
create trigger profiles_role_immutable
  before update on public.profiles
  for each row execute procedure public.prevent_profile_role_change();

drop policy if exists "Profiles are private to their owner" on public.profiles;
create policy "Profile owners can read their profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "Profile owners can update their profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
create policy "Application admins can read profiles"
  on public.profiles for select to authenticated
  using (public.is_app_admin());
create policy "Application admins can update profiles"
  on public.profiles for update to authenticated
  using (public.is_app_admin())
  with check (public.is_app_admin());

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
      when lower(coalesce(new.email, '')) = 'styrczxpro@gmail.com' then 'admin'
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

update public.profiles
set role = 'admin'
where id in (
  select id
  from auth.users
  where lower(email) = 'styrczxpro@gmail.com'
);
