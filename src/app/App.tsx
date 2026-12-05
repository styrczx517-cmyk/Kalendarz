import { lazy, Suspense, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Activity, BookOpen, CalendarDays, CheckSquare, ChevronRight, Clock3, Crown, FolderKanban, Heart, LayoutDashboard, LogOut, Menu, Moon, Sun, Timer, X } from 'lucide-react'
import { Providers } from './providers'
import { AuthPage } from '../pages/AuthPage'
import { getSupabase, isSupabaseConfigured } from '../lib/supabase'
import { useUiStore } from '../stores/ui'
import { isAppRole } from '../types/app'
import type { AppRole, Section } from '../types/app'

const CalendarPage = lazy(() => import('../pages/CalendarPage').then((module) => ({ default: module.CalendarPage })))
const DashboardPage = lazy(() => import('../pages/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const NotesPage = lazy(() => import('../pages/NotesPage').then((module) => ({ default: module.NotesPage })))
const RecordsPage = lazy(() => import('../pages/RecordsPage').then((module) => ({ default: module.RecordsPage })))
const HabitsPage = lazy(() => import('../features/habits/HabitsPage').then((module) => ({ default: module.HabitsPage })))
const MoodPage = lazy(() => import('../features/mood/MoodPage').then((module) => ({ default: module.MoodPage })))
const AdminShell = lazy(() => import('../features/admin/AdminShell').then((module) => ({ default: module.AdminShell })))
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
const labels: Record<string, string> = { '/': 'Przegląd', '/calendar': 'Kalendarz', '/tasks': 'Zadania', '/notes': 'Notatki', '/journal': 'Dziennik', '/habits': 'Nawyki', '/mood': 'Nastrój', '/projects': 'Projekty', '/time': 'Zarządzanie czasem', '/countdowns': 'Odliczanie', '/admin': 'Panel administratora', '/admin/users': 'Zarządzanie użytkownikami', '/settings': 'Ustawienia konta' }
const moduleBySection: Partial<Record<Section, string>> = {
  overview: 'analytics',
  calendar: 'calendar',
  tasks: 'tasks',
  notes: 'notes',
  journal: 'journal',
  habits: 'habits',
  mood: 'mood',
  projects: 'projects',
  'time-manager': 'time_tracking',
  countdowns: 'countdowns',
}
type ModuleAccess = { read: boolean; write: boolean }

function parseModulePermissionResponse(value: unknown): { role: AppRole; modules: Record<string, ModuleAccess> } {
  if (!value || typeof value !== 'object') throw new Error('Nieprawidłowa odpowiedź uprawnień.')
  const response = value as Record<string, unknown>
  if (typeof response.role !== 'string' || !isAppRole(response.role)) throw new Error('Nieprawidłowa rola konta.')
  if (!response.modules || typeof response.modules !== 'object') throw new Error('Brak konfiguracji uprawnień modułów.')
  const modules: Record<string, ModuleAccess> = {}
  for (const [module, access] of Object.entries(response.modules)) {
    if (!access || typeof access !== 'object') throw new Error(`Nieprawidłowe uprawnienia modułu: ${module}.`)
    const value = access as Record<string, unknown>
    if (typeof value.read !== 'boolean' || typeof value.write !== 'boolean') {
      throw new Error(`Nieprawidłowe uprawnienia modułu: ${module}.`)
    }
    modules[module] = { read: value.read, write: value.write }
  }
  return { role: response.role, modules }
}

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
  const [hasAdminAccess, setHasAdminAccess] = useState(false)
  const [permissionsReady, setPermissionsReady] = useState(false)
  const [permissionError, setPermissionError] = useState('')
  const [moduleAccess, setModuleAccess] = useState<Record<string, ModuleAccess>>({})
  const location = useLocation()
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const { data, error } = await getSupabase().rpc('current_module_permissions')
        if (error) throw error
        const permissions = parseModulePermissionResponse(data)
        if (active) {
          setModuleAccess(permissions.modules)
          setHasAdminAccess(
            permissions.role === 'owner'
            || permissions.role === 'admin'
            || (permissions.role === 'moderator' && permissions.modules.analytics?.read === true),
          )
        }
      } catch (reason) {
        console.error('Nie udało się pobrać uprawnień modułów:', reason)
        if (active) setPermissionError(reason instanceof Error ? reason.message : 'Nie udało się pobrać uprawnień.')
      } finally {
        if (active) setPermissionsReady(true)
      }
    })()
    return () => { active = false }
  }, [session.user.id])
  const visibleNavigation = navigation.filter(({ section }) => {
    const module = moduleBySection[section]
    return module !== undefined && moduleAccess[module]?.read
  })
  const fallbackRoute = visibleNavigation[0]?.to ?? (hasAdminAccess ? '/admin' : null)
  const hasModuleAccess = (...modules: string[]) => modules.every((module) => moduleAccess[module]?.read === true)
  const requireModules = (modules: string[], element: React.ReactNode) => {
    if (hasModuleAccess(...modules)) return element
    return fallbackRoute ? <Navigate to={fallbackRoute} replace /> : <div className="notice">To konto nie ma dostępu do żadnych modułów. Skontaktuj się z administratorem.</div>
  }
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
      <nav className="main-nav" aria-label="Menu główne">{visibleNavigation.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span>{location.pathname === to && <ChevronRight className="nav-chevron" size={15} />}</NavLink>)}</nav>
      {hasAdminAccess && <><div className="side-label admin-side-label">ADMINISTRACJA</div><nav className="main-nav" aria-label="Administracja"><NavLink to="/admin" onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}><Crown size={18} strokeWidth={1.8} /><span>Panel administratora</span>{location.pathname === '/admin' && <ChevronRight className="nav-chevron" size={15} />}</NavLink></nav></>}
      <div className="sidebar-bottom"><div className="sidebar-promo"><span className="promo-star">✦</span><strong>Twoja przestrzeń,<br />Twój rytm.</strong><span>Planuj z uważnością.</span></div>
        <div className="profile-row"><button className="avatar profile-avatar-button" aria-label="Otwórz profil" onClick={() => window.location.assign('/settings')}>{initials}</button><button className="profile-name profile-name-button" onClick={() => window.location.assign('/settings')}><strong>{name}</strong><small>{user.email}</small></button><button className="icon-button" aria-label="Wyloguj się" title="Wyloguj się" onClick={() => void signOut()}><LogOut size={16} /></button></div>
      </div>
    </aside>
    <div className="main-column"><header className="topbar"><button className="icon-button mobile-menu-button" aria-label={menuOpen ? 'Zamknij menu' : 'Otwórz menu'} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button><div className="breadcrumb"><span>Twoja przestrzeń</span><ChevronRight size={14} /><strong>{labels[location.pathname] ?? 'Przegląd'}</strong></div><div className="topbar-actions"><span className="timezone"><Clock3 size={14} /> Europe/Warsaw</span><button className="icon-button theme-toggle" aria-label={dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'} title={dark ? 'Jasny motyw' : 'Ciemny motyw'} onClick={toggleTheme}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button><button className="avatar top-avatar" aria-label="Otwórz ustawienia konta" onClick={() => window.location.assign('/settings')}>{initials}</button></div></header>
      <main className="main-content">
        {!permissionsReady
          ? <div className="loading-state"><span className="spinner" />Sprawdzanie dostępu…</div>
          : permissionError
            ? <div className="notice error" role="alert">Nie udało się zweryfikować uprawnień. Odśwież aplikację lub skontaktuj się z administratorem. <button className="button secondary" onClick={() => window.location.reload()}>Odśwież</button></div>
            : <Suspense fallback={<div className="loading-state"><span className="spinner" />Ładowanie widoku…</div>}><Routes>
              <Route path="/" element={requireModules(['analytics'], <DashboardPage userId={user.id} name={name} />)} />
              <Route path="/calendar" element={requireModules(['calendar', 'events'], <CalendarPage userId={user.id} />)} />
              <Route path="/tasks" element={requireModules(['tasks'], <RecordsPage kind="tasks" userId={user.id} />)} />
              <Route path="/notes" element={requireModules(['notes'], <NotesPage userId={user.id} />)} />
              <Route path="/journal" element={requireModules(['journal'], <RecordsPage kind="journal" userId={user.id} />)} />
              <Route path="/countdowns" element={requireModules(['countdowns'], <RecordsPage kind="countdowns" userId={user.id} />)} />
              <Route path="/habits" element={requireModules(['habits'], <HabitsPage userId={user.id} />)} />
              <Route path="/mood" element={requireModules(['mood'], <MoodPage userId={user.id} />)} />
              <Route path="/projects" element={requireModules(['projects'], <ProjectsPage userId={user.id} />)} />
              <Route path="/time" element={requireModules(['time_tracking'], <TimeManagerPage userId={user.id} />)} />
              <Route path="/settings" element={requireModules(['settings'], <SettingsPage userId={user.id} email={user.email ?? ''} displayName={name} />)} />
              <Route path="/admin/*" element={hasAdminAccess ? <AdminShell /> : fallbackRoute ? <Navigate to={fallbackRoute} replace /> : <div className="notice">Brak uprawnień administratora.</div>} />
              <Route path="*" element={fallbackRoute ? <Navigate to={fallbackRoute} replace /> : <div className="notice">To konto nie ma dostępu do żadnych modułów. Skontaktuj się z administratorem.</div>} />
            </Routes></Suspense>}
      </main>
      <footer className="app-footer"><span>PRIVATE CALENDAR <span className="footer-dot">✦</span> TWOJE DANE, TWOJA PRZESTRZEŃ</span><span>Wszystkie czasy: Europe/Warsaw</span></footer>
    </div>
  </div>
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupPage />
  return <Providers><BrowserRouter><AuthenticationGate /></BrowserRouter></Providers>
}
