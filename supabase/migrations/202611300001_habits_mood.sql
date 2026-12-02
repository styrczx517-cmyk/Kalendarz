create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text,
  frequency text not null default 'daily' check (frequency in ('daily', 'weekly')),
  target_per_week smallint not null default 7 check (target_per_week between 1 and 7),
  color text not null default '#7667e8' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index habits_user_active_idx on public.habits(user_id, created_at) where archived_at is null;

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  completed boolean not null default true,
  created_at timestamptz not null default now(),
  unique (habit_id, log_date)
);
create index habit_logs_user_date_idx on public.habit_logs(user_id, log_date desc);

create table public.mood_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  mood text not null check (mood in ('great', 'good', 'okay', 'low', 'rough')),
  reflection text not null default '' check (char_length(reflection) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date)
);
create index mood_entries_user_date_idx on public.mood_entries(user_id, entry_date desc);

alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.mood_entries enable row level security;

create policy "Habits are private to their owner" on public.habits for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "Habit logs are private and belong to an owned habit" on public.habit_logs for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = (select auth.uid()))
  );
create policy "Mood entries are completely private" on public.mood_entries for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.habits, public.habit_logs, public.mood_entries from anon, public;
grant select, insert, update, delete on public.habits, public.habit_logs, public.mood_entries to authenticated;
