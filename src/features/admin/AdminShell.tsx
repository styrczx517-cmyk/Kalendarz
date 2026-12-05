import { useQuery } from '@tanstack/react-query'
import { ChevronRight, KeyRound, LayoutDashboard, Shield, Users } from 'lucide-react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { getSupabase } from '../../lib/supabase'
import { AdminDashboard } from './AdminDashboard'
import { AdminUsersPage } from './AdminPage'
import { AdminPermissionsPage } from './AdminPermissionsPage'
import { isAppRole } from '../../types/app'

export function AdminShell() {
  const location = useLocation()
  const isUsersPage = location.pathname.startsWith('/admin/users')
  const isPermissionsPage = location.pathname.startsWith('/admin/permissions')
  const { data: administrator, error: administratorError } = useQuery({
    queryKey: ['admin-identity'],
    queryFn: async () => {
      const { data, error } = await getSupabase().auth.getUser()
      if (error) throw error
      if (!data.user) throw new Error('Nie znaleziono aktywnej sesji administratora.')
      const { data: profile, error: profileError } = await getSupabase()
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single()
      if (profileError) throw profileError
      if (!isAppRole(profile.role)) throw new Error('Rola konta nie jest poprawnie skonfigurowana.')
      return {
        email: data.user?.email ?? '',
        name: data.user?.user_metadata.display_name ?? data.user?.email?.split('@')[0] ?? 'Administrator',
        role: profile.role,
      }
    },
    staleTime: 5 * 60_000,
  })

  return <div className="admin-shell">
    <aside className="admin-sidebar">
      <div className="admin-brand"><span className="brand-mark"><Shield size={17} /></span><span>ADMIN<span> CENTER</span></span></div>
      <span className="admin-nav-label">ZARZĄDZANIE</span>
      <nav className="admin-nav" aria-label="Nawigacja administratora">
        <NavLink to="/admin" end className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={17} /><span>Dashboard</span>
        </NavLink>
        {(administrator?.role === 'owner' || administrator?.role === 'admin') && <>
          <NavLink to="/admin/users" className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}>
            <Users size={17} /><span>Użytkownicy</span>
          </NavLink>
          <NavLink to="/admin/permissions" className={({ isActive }) => `admin-nav-link ${isActive ? 'active' : ''}`}>
            <KeyRound size={17} /><span>Role i uprawnienia</span>
          </NavLink>
        </>}
      </nav>
    </aside>
    <div className="admin-main">
      <header className="admin-topbar">
        <div className="admin-breadcrumb"><span>Admin Center</span><ChevronRight size={14} /><strong>{isUsersPage ? 'Użytkownicy' : isPermissionsPage ? 'Role i uprawnienia' : 'Dashboard'}</strong></div>
        <div className="admin-topbar-profile">
          <span className="admin-profile-avatar">{(administrator?.name || 'A').slice(0, 1).toLocaleUpperCase('pl')}</span>
          <span><strong>{administrator?.name || 'Administrator'}</strong><small>{administrator?.email || 'Aktywna sesja administratora'}</small></span>
        </div>
      </header>
      {administratorError && <div className="notice error admin-identity-error" role="alert">Nie udało się pobrać danych administratora: {administratorError.message}</div>}
      <div className="admin-main-content">
        <Routes>
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={administrator?.role === 'owner' || administrator?.role === 'admin' ? <AdminUsersPage actorRole={administrator.role} /> : <Navigate to="/admin" replace />} />
          <Route path="permissions" element={administrator?.role === 'owner' || administrator?.role === 'admin' ? <AdminPermissionsPage actorRole={administrator.role} /> : <Navigate to="/admin" replace />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </div>
    </div>
  </div>
}
