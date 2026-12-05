import { useQuery } from '@tanstack/react-query'
import { Activity, CalendarDays, CheckSquare, HardDrive, ShieldCheck, StickyNote, UserRound, UserRoundCheck, UserRoundX, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getSupabase } from '../../lib/supabase'

type ActivityPoint = { date: string; count: number }
type DashboardSummary = {
  total_users: number
  administrator_count: number
  active_accounts_30d: number
  blocked_accounts: number
  new_registrations_7d: number
  event_count: number
  task_count: number
  note_count: number
  attachment_count: number
  attachment_metadata_bytes: number
  public_table_count: number
  rls_enabled_table_count: number
  daily_activity: ActivityPoint[]
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

function formatActivityDate(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })
}

export function AdminDashboard() {
  const [activityPeriod, setActivityPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['admin-dashboard-summary'],
    queryFn: async () => {
      const { data: summary, error: queryError } = await getSupabase().rpc('admin_dashboard_summary')
      if (queryError) throw queryError
      return summary as DashboardSummary
    },
    refetchInterval: 60_000,
  })
  const chartData = useMemo(() => {
    const activity = data?.daily_activity ?? []
    if (activityPeriod === 'daily') return activity

    const groups = new Map<string, number>()
    for (const point of activity) {
      let key = point.date.slice(0, 7) + '-01'
      if (activityPeriod === 'weekly') {
        const date = new Date(`${point.date}T00:00:00Z`)
        date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
        key = date.toISOString().slice(0, 10)
      }
      groups.set(key, (groups.get(key) ?? 0) + point.count)
    }
    return [...groups].map(([date, count]) => ({ date, count }))
  }, [activityPeriod, data?.daily_activity])

  if (isLoading) return <div className="loading-state"><span className="spinner" />Pobieranie zagregowanych danych…</div>
  if (error) return <div className="notice error" role="alert">
    Nie udało się pobrać danych dashboardu: {error.message}
    <button className="button secondary" onClick={() => void refetch()}>Spróbuj ponownie</button>
  </div>
  if (!data) return <div className="admin-empty">Brak danych dashboardu.</div>

  const rlsIsComplete = data.public_table_count > 0 && data.public_table_count === data.rls_enabled_table_count
  const periodLabels = { daily: 'Dziennie', weekly: 'Tygodniowo', monthly: 'Miesięcznie' }
  const cards = [
    { label: 'Wszyscy użytkownicy', value: data.total_users, hint: 'Konta nieusunięte', icon: UserRound, tone: 'violet' },
    { label: 'Administratorzy', value: data.administrator_count, hint: 'Role OWNER i ADMIN', icon: ShieldCheck, tone: 'amber' },
    { label: 'Aktywni · 30 dni', value: data.active_accounts_30d, hint: 'Co najmniej jedno logowanie', icon: UserRoundCheck, tone: 'green' },
    { label: 'Zablokowane', value: data.blocked_accounts, hint: 'Aktywna blokada Supabase Auth', icon: UserRoundX, tone: 'red' },
    { label: 'Nowe konta · 7 dni', value: data.new_registrations_7d, hint: 'Według czasu rejestracji', icon: UserPlus, tone: 'blue' },
    { label: 'Wydarzenia', value: data.event_count, hint: 'Wszystkie kalendarze', icon: CalendarDays, tone: 'violet' },
    { label: 'Zadania', value: data.task_count, hint: 'Wszystkie konta', icon: CheckSquare, tone: 'blue' },
    { label: 'Notatki', value: data.note_count, hint: 'Aktywne, bez kosza', icon: StickyNote, tone: 'amber' },
  ]

  return <section className="page-section admin-dashboard">
    <div className="page-heading"><div><span className="eyebrow">ADMIN · PODSUMOWANIE</span><h1>Dashboard</h1><p className="muted">Zagregowane dane aplikacji. Prywatna treść użytkowników nie jest wyświetlana.</p></div></div>
    <div className="admin-dashboard-grid">
      {cards.map(({ label, value, hint, icon: Icon, tone }) => <article className="stat-card card" key={label}>
        <span className={`stat-icon ${tone}`}><Icon size={18} /></span>
        <span className="stat-label">{label}</span>
        <strong>{value.toLocaleString('pl-PL')}</strong>
        <small>{hint}</small>
      </article>)}
    </div>
    <div className="admin-dashboard-lower">
      <article className="card admin-chart-card">
        <div className="admin-card-heading"><div><span className="eyebrow">OSTATNIE 30 DNI · {periodLabels[activityPeriod].toLocaleUpperCase('pl')}</span><h2><Activity size={17} />Aktywność aplikacji</h2></div>
          <div className="admin-period-switch" role="group" aria-label="Agregacja wykresu aktywności">
            {(['daily', 'weekly', 'monthly'] as const).map((period) => <button key={period} type="button" className={activityPeriod === period ? 'active' : ''} aria-pressed={activityPeriod === period} onClick={() => setActivityPeriod(period)}>{periodLabels[period]}</button>)}
          </div>
        </div>
        <p className="muted">Utworzone wydarzenia, zadania, notatki, wpisy dziennika, projekty i nawyki. Pokazujemy wyłącznie liczbę rekordów.</p>
        <div className="admin-activity-chart">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
              <defs><linearGradient id="adminActivityGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7667e8" stopOpacity={0.28} /><stop offset="95%" stopColor="#7667e8" stopOpacity={0.01} /></linearGradient></defs>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatActivityDate} tick={{ fill: 'var(--muted)', fontSize: 10 }} tickLine={false} axisLine={false} minTickGap={22} />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} tickLine={false} axisLine={false} />
              <Tooltip labelFormatter={(value) => formatActivityDate(String(value))} formatter={(value) => [value, 'Utworzone rekordy']} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)', fontSize: 11 }} />
              <Area type="monotone" dataKey="count" stroke="#7667e8" strokeWidth={2} fill="url(#adminActivityGradient)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </article>
      <div className="admin-health-column">
        <article className="card admin-health-card">
          <div className="admin-health-icon"><ShieldCheck size={18} /></div>
          <div><strong>Row Level Security</strong><p>{rlsIsComplete ? 'Włączone na wszystkich tabelach publicznych.' : `Włączone na ${data.rls_enabled_table_count} z ${data.public_table_count} tabel publicznych.`}</p></div>
          <span className={`admin-health-state ${rlsIsComplete ? 'healthy' : 'warning'}`}>{rlsIsComplete ? 'OK' : 'SPRAWDŹ'}</span>
        </article>
        <article className="card admin-health-card">
          <div className="admin-health-icon"><HardDrive size={18} /></div>
          <div><strong>Załączniki</strong><p>{data.attachment_count.toLocaleString('pl-PL')} metadanych, suma deklarowanych rozmiarów plików: {formatBytes(data.attachment_metadata_bytes)}. To nie jest pomiar całego Storage.</p></div>
        </article>
        <article className="card admin-health-card">
          <div className="admin-health-icon"><ShieldCheck size={18} /></div>
          <div><strong>Kopie zapasowe</strong><p>Status kopii projektu nie jest dostępny z aplikacji; sprawdź go w panelu Supabase.</p></div>
          <span className="admin-health-state unavailable">NIEDOSTĘPNE</span>
        </article>
      </div>
    </div>
  </section>
}
