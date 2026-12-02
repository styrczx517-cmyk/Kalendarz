create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 140),
  description text,
  image_url text,
  status text not null default 'active'
    check (status in ('planning', 'active', 'paused', 'completed', 'cancelled')),
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high')),
  starts_at timestamptz,
  ends_at timestamptz,
  progress integer not null default 0 check (progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_status_idx on public.projects(user_id, status);

alter table public.tasks
  add column if not exists project_id uuid references public.projects(id) on delete set null;

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 140),
  description text,
  due_at timestamptz,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);
create index project_milestones_project_idx on public.project_milestones(project_id, due_at);

create table public.time_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  title text not null check (char_length(title) between 1 and 140),
  mode text not null default 'stopwatch'
    check (mode in ('stopwatch', 'pomodoro', 'countdown')),
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  planned_seconds integer,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index time_sessions_user_started_idx on public.time_sessions(user_id, started_at desc);
create index time_sessions_project_idx on public.time_sessions(project_id);

alter table public.projects enable row level security;
alter table public.project_milestones enable row level security;
alter table public.time_sessions enable row level security;

create policy "Projects are private to their owner" on public.projects for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Project milestones belong to an owned project" on public.project_milestones for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
  );

create policy "Time sessions are private to their owner" on public.time_sessions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      project_id is null
      or exists (
        select 1 from public.projects p
        where p.id = project_id and p.user_id = (select auth.uid())
      )
    )
  );

revoke all on public.projects, public.project_milestones, public.time_sessions from anon, public;
grant select, insert, update, delete on public.projects, public.project_milestones, public.time_sessions to authenticated;
