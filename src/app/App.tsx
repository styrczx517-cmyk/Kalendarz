import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Activity, BookOpen, CalendarDays, CheckSquare, ChevronRight, Clock3, Crown, FolderKanban, Heart, LayoutDashboard, LogOut, Menu, Moon, Sun, Timer, X } from 'lucide-react'
import { Providers } from './providers'
import { AuthPage } from '../pages/AuthPage'
import { getSupabase, isSupabaseConfigured } from '../lib/supabase'
import { useUiStore } from '../stores/ui'
import type { Section } from '../types/app'

const CalendarPage = lazy(() => import('../pages/CalendarPage').then((module) => ({ default: module.CalendarPage })))
const DashboardPage = lazy(() => import('../pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const NotesPage = lazy(() => import('../pages/NotesPage').then((module) => ({ default: module.NotesPage })))
const RecordsPage = lazy(() => import('../pages/RecordsPage').then((module) => ({ default: module.RecordsPage })))
const HabitsPage = lazy(() => import('../features/habits/HabitsPage').then((module) => ({ default: module.HabitsPage })))
const MoodPage = lazy(() => import('../features/mood/MoodPage').then((module) => ({ default: module.MoodPage })))
const AdminPage = lazy(() => import('../features/admin/AdminPage').then((module) => ({ default: module.AdminPage })))
const ProjectsPage = lazy(() => import('../features/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })))
const TimeManagerPage = lazy(() => import('../features/time-manager/TimeManagerPage').then((module) => ({ default: module.TimeManagerPage })))
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })))

const navigation: { to: string; label: string; icon: typeof LayoutDashboard; section: Section }[] = [
  { to: '/', label: 'Przegląd', icon: LayoutDashboard, section: 'overview' },
  { to: '/calendar', label: 'Kalendarz', icon: CalendarDays, section: 'calendar' },
  { to: '/tasks', label: 'Zadania', icon: CheckSquare, section: 'tasks' },
  { to: '/notes', label: 'Notatki', icon: BookOpen, section: 'notes' },
  { to: '/journal', label: 'Dziennik', icon: BookOpen, section: 'journal' },
  { to: '/habits', label: 'Nawyki', icon: Activity, section: 'habits' },
  { to: '/mood', label: 'Nastrój', icon: Heart, section: 'mood' },
  { to: '/projects', label: 'Projekty', icon: FolderKanban, section: 'projects' },
  { to: '/time', label: 'Zarządzanie czasem', icon: Timer, section: 'time-manager' },
  { to: '/countdowns', label: 'Odliczanie', icon: Clock3, section: 'countdowns' },
]
const labels: Record<string, string> = { '/': 'Przegląd', '/calendar': 'Kalendarz', '/tasks': 'Zadania', '/notes': 'Notatki', '/journal': 'Dziennik', '/habits': 'Nawyki', '/mood': 'Nastrój', '/projects': 'Projekty', '/time': 'Zarządzanie czasem', '/countdowns': 'Odliczanie', '/admin': 'Panel administratora', '/settings': 'Ustawienia konta' }

function SetupPage() {
  return <main className="setup-page"><div className="setup-card card"><span className="brand-mark"><CalendarDays size={22} /></span><span className="eyebrow">PRIVATE CALENDAR · PREMIUM</span><h1>Połącz swoją prywatną przestrzeń</h1><p>Aplikacja jest gotowa, ale nie ma jeszcze połączenia z Supabase. Skonfiguruj projekt, aby bezpiecznie zapisywać dane.</p><ol><li>Utwórz projekt w Supabase.</li><li>Skopiuj <code>.env.example</code> do <code>.env.local</code> i uzupełnij URL oraz klucz anon/public.</li><li>Uruchom migrację z <code>supabase/migrations</code> w Supabase CLI.</li><li>Wróć tutaj i odśwież stronę.</li></ol><pre>npm run dev</pre><span className="setup-note">Klucz service_role nie jest wymagany i nie może być umieszczany w frontendzie.</span></div></main>
}

function AuthenticationGate() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recoveringPassword, setRecoveringPassword] = useState(false)
  useEffect(() => {
    const client = getSupabase()
    void client.auth.getSession().then(({ data, error }) => {
      if (error) console.error('Nie udało się odczytać sesji:', error)
      setSession(data.session)
      setLoading(false)
    })
    const { data: subscription } = client.auth.onAuthStateChange((event, currentSession) => {
      setSession(currentSession)
      if (event === 'PASSWORD_RECOVERY') setRecoveringPassword(true)
      setLoading(false)
    })
    return () => subscription.subscription.unsubscribe()
  }, [])
  if (loading) return <div className="loading-screen"><span className="spinner" />Przygotowujemy Twoją przestrzeń…</div>
  if (recoveringPassword && session) return <PasswordRecoveryPage />
  return session ? <Workspace session={session} /> : <AuthPage />
}

function PasswordRecoveryPage() {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { error: updateError } = await getSupabase().auth.updateUser({ password })
      if (updateError) throw updateError
      setDone(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Nie udało się zmienić hasła.')
    } finally {
      setBusy(false)
    }
  }
  return <main className="recovery-page"><section className="auth-form-wrap card"><span className="eyebrow">BEZPIECZEŃSTWO KONTA</span><h2>{done ? 'Hasło zmienione' : 'Ustaw nowe hasło'}</h2><p className="muted">{done ? 'Twoje hasło zostało zaktualizowane. Możesz wrócić do aplikacji.' : 'Wybierz nowe, bezpieczne hasło (minimum 8 znaków).'}</p>{!done && <form className="auth-form" onSubmit={(event) => void submit(event)}><label>Nowe hasło<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <div className="notice error" role="alert">{error}</div>}<button className="button primary wide" disabled={busy}>{busy ? 'Zapisywanie…' : 'Zmień hasło'}</button></form>}{done && <button className="button primary wide" onClick={() => window.location.assign('/')}>Przejdź do kalendarza →</button>}</section></main>
}

function Workspace({ session }: { session: Session }) {
  const dark = useUiStore((state) => state.dark)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const [menuOpen, setMenuOpen] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const location = useLocation()
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  useEffect(() => {
    let active = true
    void getSupabase()
      .from('profiles')
      .select('role')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => { if (active) setIsAdmin(data?.role === 'admin') })
    return () => { active = false }
  }, [session.user.id])
  const user = session.user
  const name = user.user_metadata.display_name || user.email?.split('@')[0] || 'Użytkowniku'
  const initials = name.slice(0, 1).toLocaleUpperCase('pl')
  async function signOut() {
    const { error } = await getSupabase().auth.signOut()
    if (error) console.error('Nie udało się wylogować:', error)
  }
  return <div className="app-shell">
    {menuOpen && <button className="mobile-scrim" aria-label="Zamknij menu" onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? 'mobile-open' : ''}`}>
      <NavLink to="/" className="brand-lockup"><span className="brand-mark"><CalendarDays size={20} /></span><span>private<span className="brand-light">calendar</span></span></NavLink>
      <div className="side-label">MENU GŁÓWNE</div>
      <nav className="main-nav" aria-label="Menu główne">{navigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{location.pathname === to && <ChevronRight className="nav-chevron" size={15} />}</NavLink>)}</nav>
      {isAdmin && <><div className="side-label admin-side-label">ADMINISTRACJA</div><nav className="main-nav" aria-label="Administracja"><NavLink to="/admin" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Crown size={18} strokeWidth={1.8} /><span>Panel administratora</span>{location.pathname === '/admin' && <ChevronRight className="nav-chevron" size={15} />}</NavLink></nav></>}
      <div className="sidebar-bottom"><div className="sidebar-promo"><span className="promo-star">✦</span><strong>Twoja przestrzeń,<br />Twój rytm.</strong><span>Planuj z uważnością.</span></div>
        <div className="profile-row"><button className="avatar profile-avatar-button" aria-label="Otwórz profil" onClick={() => window.location.assign('/settings')}>{initials}</button><button className="profile-name profile-name-button" onClick={() => window.location.assign('/settings')}><strong>{name}</strong><small>{user.email}</small></button><button className="icon-button" aria-label="Wyloguj się" title="Wyloguj się" onClick={() => void signOut()}><LogOut size={16} /></button></div>
      </div>
    </aside>
    <div className="main-column"><header className="topbar"><button className="icon-button mobile-menu-button" aria-label={menuOpen ? 'Zamknij menu' : 'Otwórz menu'} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button><div className="breadcrumb"><span>Twoja przestrzeń</span><ChevronRight size={14} /><strong>{labels[location.pathname] ?? 'Przegląd'}</strong></div><div className="topbar-actions"><span className="timezone"><Clock3 size={14} /> Europe/Warsaw</span><button className="icon-button theme-toggle" aria-label={dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'} title={dark ? 'Jasny motyw' : 'Ciemny motyw'} onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><button className="avatar top-avatar" aria-label="Otwórz ustawienia konta" onClick={() => window.location.assign('/settings')}>{initials}</button></div></header>
      <main className="main-content"><Suspense fallback={<div className="loading-state"><span className="spinner" />Ładowanie widoku…</div>}><Routes><Route path="/" element={<DashboardPage userId={user.id} name={name} />} /><Route path="/calendar" element={<CalendarPage userId={user.id} />} /><Route path="/tasks" element={<RecordsPage kind="tasks" userId={user.id} />} /><Route path="/notes" element={<NotesPage userId={user.id} />} /><Route path="/journal" element={<RecordsPage kind="journal" userId={user.id} />} /><Route path="/countdowns" element={<RecordsPage kind="countdowns" userId={user.id} />} /><Route path="/habits" element={<HabitsPage userId={user.id} />} /><Route path="/mood" element={<MoodPage userId={user.id} />} /><Route path="/projects" element={<ProjectsPage userId={user.id} />} /><Route path="/time" element={<TimeManagerPage userId={user.id} />} /><Route path="/settings" element={<SettingsPage userId={user.id} email={user.email ?? ''} displayName={name} />} /><Route path="/admin" element={isAdmin ? <AdminPage /> : <Navigate to="/" replace />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></Suspense></main>
      <footer className="app-footer"><span>PRIVATE CALENDAR <span className="footer-dot">✦</span> TWOJE DANE, TWOJA PRZESTRZEŃ</span><span>Wszystkie czasy: Europe/Warsaw</span></footer>
    </div>
  </div>
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupPage />
  return <Providers><BrowserRouter><AuthenticationGate /></BrowserRouter></Providers>
}
