create or replace function public.admin_dashboard_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  daily_activity jsonb;
begin
  if not coalesce(public.has_module_permission('analytics', 'read'), false) then
    raise exception 'Analytics access is required to view dashboard metrics';
  end if;

  with days as (
    select generated.generated_day::date as activity_date
    from pg_catalog.generate_series(
      (current_date - 29)::timestamp,
      current_date::timestamp,
      interval '1 day'
    ) as generated(generated_day)
  ),
  activity_records as (
    select created_at::date as activity_date from public.events
    union all
    select created_at::date from public.tasks
    union all
    select created_at::date from public.notes where deleted_at is null
    union all
    select created_at::date from public.journal_entries where deleted_at is null
    union all
    select created_at::date from public.projects
    union all
    select created_at::date from public.habits
  ),
  activity_counts as (
    select activity_date, count(*)::integer as record_count
    from activity_records
    where activity_date >= current_date - 29
    group by activity_date
  )
  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'date', days.activity_date,
        'count', coalesce(activity_counts.record_count, 0)
      )
      order by days.activity_date
    ),
    '[]'::jsonb
  )
  into daily_activity
  from days
  left join activity_counts using (activity_date);

  return pg_catalog.jsonb_build_object(
    'total_users', (
      select count(*)::integer
      from auth.users
      where deleted_at is null
    ),
    'administrator_count', (
      select count(*)::integer
      from public.profiles
      where role in ('owner', 'admin')
    ),
    'active_accounts_30d', (
      select count(*)::integer
      from auth.users
      where deleted_at is null
        and last_sign_in_at >= now() - interval '30 days'
        and (banned_until is null or banned_until <= now())
    ),
    'blocked_accounts', (
      select count(*)::integer
      from auth.users
      where deleted_at is null
        and banned_until > now()
    ),
    'new_registrations_7d', (
      select count(*)::integer
      from auth.users
      where deleted_at is null
        and created_at >= now() - interval '7 days'
    ),
    'event_count', (select count(*)::integer from public.events),
    'task_count', (select count(*)::integer from public.tasks),
    'note_count', (
      select count(*)::integer
      from public.notes
      where deleted_at is null
    ),
    'attachment_count', (select count(*)::integer from public.attachments),
    'attachment_metadata_bytes', (
      select coalesce(sum(size_bytes), 0)::bigint
      from public.attachments
    ),
    'public_table_count', (
      select count(*)::integer
      from pg_catalog.pg_class as relation
      join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relkind in ('r', 'p')
    ),
    'rls_enabled_table_count', (
      select count(*)::integer
      from pg_catalog.pg_class as relation
      join pg_catalog.pg_namespace as namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relkind in ('r', 'p')
        and relation.relrowsecurity
    ),
    'daily_activity', daily_activity
  );
end;
$$;

revoke all on function public.admin_dashboard_summary() from public, anon;
grant execute on function public.admin_dashboard_summary() to authenticated;
