import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, BookOpen, CalendarDays, CheckSquare, Clock3, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getSupabase } from '../lib/supabase'

type Props = { userId: string; name: string }

export function DashboardPage({ userId, name }: Props) {
  const [now] = useState(() => new Date())
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', userId],
    queryFn: async () => {
      const client = getSupabase()
      const [events, tasks, notes, journal] = await Promise.all([
        client.from('events').select('created_at'),
        client.from('tasks').select('id,status'),
        client.from('notes').select('id').eq('scope', 'private').is('deleted_at', null),
        client.from('journal_entries').select('id').is('deleted_at', null),
      ])
      const result = [events, tasks, notes, journal].find((item) => item.error)
      if (result?.error) throw result.error
      const monthly = Array.from({ length: 6 }, (_, index) => {
        const date = new Date()
        date.setDate(1)
        date.setMonth(date.getMonth() - (5 - index))
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
        const monthEvents = (events.data ?? []).filter((row) => row.created_at?.slice(0, 7) === key).length
        return { month: date.toLocaleDateString('pl-PL', { month: 'short' }), wydarzenia: monthEvents }
      })
      return {
        events: events.data?.length ?? 0,
        tasks: tasks.data?.filter((task) => task.status === 'done').length ?? 0,
        notes: notes.data?.length ?? 0,
        journal: journal.data?.length ?? 0,
        monthly,
      }
    },
  })
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Dzień dobry' : hour < 18 ? 'Miłego popołudnia' : 'Dobry wieczór'

  return <section className="page-section">
    <div className="welcome-card">
      <div><span className="eyebrow"><Sparkles size={13} /> TWOJA PRZESTRZEŃ</span><h1>{greeting}{name ? `, ${name}` : ''}.</h1><p>Planuj świadomie. Twórz przestrzeń na to, co naprawdę ważne.</p></div>
      <div className="welcome-date">{now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}<span>Europe/Warsaw · CET</span></div>
    </div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    <div className="section-title"><div><span className="eyebrow">W PIGUŁCE</span><h2>Twoja przestrzeń</h2></div><Link to="/calendar" className="subtle-link">Otwórz kalendarz <ArrowUpRight size={15} /></Link></div>
    <div className="stats-grid">
      <article className="stat-card card"><span className="stat-icon violet"><CalendarDays size={18} /></span><span className="stat-label">Wydarzenia</span><strong>{isLoading ? '—' : data?.events ?? 0}</strong><span className="stat-foot">w Twoim kalendarzu</span></article>
      <article className="stat-card card"><span className="stat-icon green"><CheckSquare size={18} /></span><span className="stat-label">Ukończone zadania</span><strong>{isLoading ? '—' : data?.tasks ?? 0}</strong><span className="stat-foot">małe kroki, duży postęp</span></article>
      <article className="stat-card card"><span className="stat-icon amber"><BookOpen size={18} /></span><span className="stat-label">Prywatne notatki</span><strong>{isLoading ? '—' : data?.notes ?? 0}</strong><span className="stat-foot">pomysły tylko dla Ciebie</span></article>
      <article className="stat-card card"><span className="stat-icon rose"><Clock3 size={18} /></span><span className="stat-label">Wpisy dziennika</span><strong>{isLoading ? '—' : data?.journal ?? 0}</strong><span className="stat-foot">Twoja osobista oś czasu</span></article>
    </div>
    <div className="dashboard-lower">
      <article className="chart-card card"><div className="card-title-row"><div><span className="eyebrow">OSTATNIE 6 MIESIĘCY</span><h2>Rytm Twojego czasu</h2></div><span className="chart-legend"><i /> Wydarzenia</span></div>{isLoading ? <div className="loading-state"><span className="spinner" /></div> : <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><LineChart data={data?.monthly ?? []} margin={{ top: 12, right: 12, left: -20, bottom: 0 }}><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="var(--line)" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} /><YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} /><Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)' }} /><Line type="monotone" dataKey="wydarzenia" stroke="#7667e8" strokeWidth={3} dot={{ r: 4, fill: '#7667e8', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} /></LineChart></ResponsiveContainer></div>}</article>
      <article className="quick-card card"><span className="eyebrow">SZYBKI DOSTĘP</span><h2>Na czym chcesz się skupić?</h2><p className="muted">Wybierz przestrzeń, której teraz potrzebujesz.</p><div className="quick-links"><Link to="/calendar"><span className="quick-icon violet"><CalendarDays size={17} /></span><span><strong>Kalendarz</strong><small>Zaplanowane chwile</small></span><ArrowUpRight size={15} /></Link><Link to="/tasks"><span className="quick-icon green"><CheckSquare size={17} /></span><span><strong>Zadania</strong><small>Jeden krok na raz</small></span><ArrowUpRight size={15} /></Link><Link to="/notes"><span className="quick-icon amber"><BookOpen size={17} /></span><span><strong>Notatki</strong><small>Pomysły i refleksje</small></span><ArrowUpRight size={15} /></Link></div></article>
    </div>
  </section>
}
