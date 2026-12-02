create extension if not exists pgcrypto;

create type public.calendar_role as enum ('OWNER', 'EDITOR', 'VIEWER');
create type public.note_scope as enum ('private', 'shared');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.calendars (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text,
  color text not null default '#7565df',
  is_shared boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index calendars_owner_id_idx on public.calendars(owner_id);

create table public.calendar_members (
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.calendar_role not null default 'VIEWER',
  joined_at timestamptz not null default now(),
  primary key (calendar_id, user_id)
);
create index calendar_members_user_id_idx on public.calendar_members(user_id);

create function public.has_calendar_role(target_calendar uuid, allowed_roles public.calendar_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.calendar_members m
    where m.calendar_id = target_calendar
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
  );
$$;
revoke all on function public.has_calendar_role(uuid, public.calendar_role[]) from public;
grant execute on function public.has_calendar_role(uuid, public.calendar_role[]) to authenticated;

create table public.calendar_invitations (
  id uuid primary key default gen_random_uuid(),
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  email text not null,
  role public.calendar_role not null default 'VIEWER',
  invited_by uuid not null references auth.users(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (calendar_id, email)
);
create index calendar_invitations_email_idx on public.calendar_invitations(lower(email));

create table public.event_categories (
  id uuid primary key default gen_random_uuid(),
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  color text not null default '#7565df',
  created_at timestamptz not null default now(),
  unique (calendar_id, name)
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  calendar_id uuid not null references public.calendars(id) on delete cascade,
  category_id uuid references public.event_categories(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  color text not null default '#7565df',
  location text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  recurrence_rule text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);
create index events_calendar_start_idx on public.events(calendar_id, starts_at);
create index events_user_start_idx on public.events(user_id, starts_at);

create function public.prevent_event_owner_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'An event creator cannot be changed';
  end if;
  return new;
end;
$$;
create trigger events_owner_immutable
  before update on public.events
  for each row execute procedure public.prevent_event_owner_change();

create table public.date_highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  calendar_id uuid references public.calendars(id) on delete cascade,
  highlight_date date not null,
  label text,
  description text,
  icon text,
  background_color text,
  text_color text,
  border_color text,
  underline boolean not null default false,
  starred boolean not null default false,
  created_at timestamptz not null default now()
);
create index date_highlights_user_date_idx on public.date_highlights(user_id, highlight_date);

create table public.note_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.note_folders(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  calendar_id uuid references public.calendars(id) on delete cascade,
  folder_id uuid references public.note_folders(id) on delete set null,
  event_id uuid references public.events(id) on delete set null,
  scope public.note_scope not null default 'private',
  title text not null default 'Nowa notatka' check (char_length(title) <= 200),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  tags text[] not null default '{}',
  favorite boolean not null default false,
  pinned boolean not null default false,
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'private' and calendar_id is null) or scope = 'shared')
);
create index notes_owner_updated_idx on public.notes(user_id, updated_at desc);
create index notes_calendar_idx on public.notes(calendar_id) where scope = 'shared';

create table public.note_versions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index note_versions_note_created_idx on public.note_versions(note_id, created_at desc);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  calendar_id uuid references public.calendars(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  due_at timestamptz,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  category text,
  progress integer not null default 0 check (progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user_due_idx on public.tasks(user_id, due_at);
create index tasks_calendar_idx on public.tasks(calendar_id);

create table public.task_subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  completed boolean not null default false,
  position integer not null default 0
);
create index task_subtasks_task_idx on public.task_subtasks(task_id, position);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 200),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  entry_date date not null default current_date,
  mood text,
  tags text[] not null default '{}',
  category text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index journal_entries_user_date_idx on public.journal_entries(user_id, entry_date desc);

create table public.countdowns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  target_date date not null,
  description text,
  icon text not null default 'calendar',
  color text not null default '#7565df',
  repeats_yearly boolean not null default false,
  created_at timestamptz not null default now()
);
create index countdowns_user_date_idx on public.countdowns(user_id, target_date);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  note_id uuid references public.notes(id) on delete cascade,
  journal_entry_id uuid references public.journal_entries(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  created_at timestamptz not null default now(),
  check (num_nonnulls(event_id, note_id, journal_entry_id) <= 1)
);
create index attachments_owner_idx on public.attachments(user_id);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid references public.events(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  remind_at timestamptz not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'push')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(event_id, task_id) = 1)
);
create index reminders_pending_idx on public.reminders(remind_at) where sent_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'Europe/Warsaw',
  locale text not null default 'pl',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  notification_preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_path text,
  format text not null check (format in ('json', 'ics', 'csv', 'zip')),
  status text not null default 'ready' check (status in ('ready', 'processing', 'failed')),
  created_at timestamptz not null default now()
);
create index backups_user_created_idx on public.backups(user_id, created_at desc);

create function public.create_user_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
declare new_calendar uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  insert into public.user_settings (user_id) values (new.id);
  insert into public.calendars (owner_id, name, is_shared)
  values (new.id, 'Mój kalendarz', false) returning id into new_calendar;
  insert into public.calendar_members (calendar_id, user_id, role)
  values (new_calendar, new.id, 'OWNER');
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_user_defaults();

alter table public.profiles enable row level security;
alter table public.calendars enable row level security;
alter table public.calendar_members enable row level security;
alter table public.calendar_invitations enable row level security;
alter table public.event_categories enable row level security;
alter table public.events enable row level security;
alter table public.date_highlights enable row level security;
alter table public.note_folders enable row level security;
alter table public.notes enable row level security;
alter table public.note_versions enable row level security;
alter table public.tasks enable row level security;
alter table public.task_subtasks enable row level security;
alter table public.journal_entries enable row level security;
alter table public.countdowns enable row level security;
alter table public.attachments enable row level security;
alter table public.reminders enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.user_settings enable row level security;
alter table public.backups enable row level security;

create policy "Profiles are private to their owner" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "Calendar members can read calendars" on public.calendars for select to authenticated
  using (public.has_calendar_role(id, array['OWNER','EDITOR','VIEWER']::public.calendar_role[]));
create policy "Owners manage calendars" on public.calendars for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Members can read membership" on public.calendar_members for select to authenticated
  using (user_id = (select auth.uid()) or public.has_calendar_role(calendar_id, array['OWNER']::public.calendar_role[]));
create policy "Owners manage membership" on public.calendar_members for all to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER']::public.calendar_role[]))
  with check (public.has_calendar_role(calendar_id, array['OWNER']::public.calendar_role[]));
create policy "Calendar owners manage invitations" on public.calendar_invitations for all to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER']::public.calendar_role[]))
  with check (public.has_calendar_role(calendar_id, array['OWNER']::public.calendar_role[]));
create policy "Invitees can read invitations" on public.calendar_invitations for select to authenticated
  using (lower(email) = lower((select auth.jwt() ->> 'email')));

create policy "Calendar members read categories" on public.event_categories for select to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER','EDITOR','VIEWER']::public.calendar_role[]));
create policy "Calendar editors manage categories" on public.event_categories for all to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]))
  with check (public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]));
create policy "Calendar members read events" on public.events for select to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER','EDITOR','VIEWER']::public.calendar_role[]));
create policy "Calendar editors create events" on public.events for insert to authenticated
  with check (user_id = (select auth.uid()) and public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]));
create policy "Calendar editors update events" on public.events for update to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]))
  with check (public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]));
create policy "Calendar editors delete events" on public.events for delete to authenticated
  using (public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[]));

create policy "Highlights belong to their user" on public.date_highlights for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Private folders belong to their user" on public.note_folders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Owners read own or shared notes" on public.notes for select to authenticated
  using (user_id = (select auth.uid()) or (scope = 'shared' and public.has_calendar_role(calendar_id, array['OWNER','EDITOR','VIEWER']::public.calendar_role[])));
create policy "Owners create notes" on public.notes for insert to authenticated
  with check (user_id = (select auth.uid()) and (scope = 'private' or public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[])));
create policy "Owners update own or shared notes" on public.notes for update to authenticated
  using (user_id = (select auth.uid()) or (scope = 'shared' and public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[])))
  with check (user_id = (select auth.uid()) or (scope = 'shared' and public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[])));
create policy "Owners delete own or shared notes" on public.notes for delete to authenticated
  using (user_id = (select auth.uid()) or (scope = 'shared' and public.has_calendar_role(calendar_id, array['OWNER','EDITOR']::public.calendar_role[])));
create policy "Note versions private to their owner" on public.note_versions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Tasks are private to their owner" on public.tasks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Subtasks are private to their owner" on public.task_subtasks for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.tasks t where t.id = task_id and t.user_id = (select auth.uid())
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.tasks t where t.id = task_id and t.user_id = (select auth.uid())
  ));
create policy "Journal entries are completely private" on public.journal_entries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Countdowns are private to their owner" on public.countdowns for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Attachments belong to their owner" on public.attachments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Reminders belong to their owner" on public.reminders for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Push subscriptions belong to their owner" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Settings belong to their owner" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Backups belong to their owner" on public.backups for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant usage on schema public to authenticated;
revoke all on all tables in schema public from anon, public;
revoke all on all sequences in schema public from anon, public;
grant select, insert, update, delete on all tables in schema public to authenticated;
