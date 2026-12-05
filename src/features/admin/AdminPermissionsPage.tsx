import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { getSupabase } from '../../lib/supabase'
import { appRoleLabels, appRoles } from '../../types/app'

type AppRole = keyof typeof appRoleLabels
type AccessLevel = 'none' | 'read' | 'write'
type OverrideLevel = AccessLevel | 'inherit'
type ModuleKey =
  | 'calendar' | 'events' | 'tasks' | 'notes' | 'journal' | 'countdowns'
  | 'notifications' | 'attachments' | 'analytics' | 'settings'
  | 'user_management' | 'backups' | 'habits' | 'mood' | 'projects' | 'time_tracking'
type UserOption = { id: string; display_name: string; email: string | null; role: AppRole }
type PermissionRow = { role: AppRole; module_key: ModuleKey; access_level: AccessLevel }
type OverrideRow = { module_key: ModuleKey; access_level: AccessLevel }

const modules: { key: ModuleKey; label: string }[] = [
  { key: 'calendar', label: 'Kalendarze' },
  { key: 'events', label: 'Wydarzenia i oznaczenia dat' },
  { key: 'tasks', label: 'Zadania' },
  { key: 'notes', label: 'Notatki' },
  { key: 'journal', label: 'Dziennik' },
  { key: 'countdowns', label: 'Odliczanie' },
  { key: 'notifications', label: 'Powiadomienia' },
  { key: 'attachments', label: 'Załączniki' },
  { key: 'analytics', label: 'Analityka' },
  { key: 'settings', label: 'Ustawienia konta' },
  { key: 'user_management', label: 'Zarządzanie użytkownikami' },
  { key: 'backups', label: 'Kopie zapasowe' },
  { key: 'habits', label: 'Nawyki' },
  { key: 'mood', label: 'Nastrój' },
  { key: 'projects', label: 'Projekty' },
  { key: 'time_tracking', label: 'Zarządzanie czasem' },
]

const levelLabels: Record<AccessLevel, string> = { none: 'Brak', read: 'Odczyt', write: 'Odczyt i zapis' }

function getDefaultLevel(rows: PermissionRow[], role: AppRole, module: ModuleKey): AccessLevel {
  return rows.find((row) => row.role === role && row.module_key === module)?.access_level ?? 'none'
}

export function AdminPermissionsPage({ actorRole }: { actorRole: 'owner' | 'admin' }) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [selectedUser, setSelectedUser] = useState<UserOption | null>(null)
  const [draft, setDraft] = useState<Partial<Record<ModuleKey, OverrideLevel>>>({})
  const [roleDraft, setRoleDraft] = useState<PermissionRow[]>([])

  useEffect(() => {
    const timer = window.setTimeout(() => setSubmittedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const { data: roleDefaults = [], error: roleDefaultsError, isLoading: defaultsLoading } = useQuery({
    queryKey: ['admin-role-permissions'],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('role_permissions')
        .select('role,module_key,access_level')
      if (error) throw error
      return data as PermissionRow[]
    },
  })
  const { data: users = [], error: usersError, isLoading: usersLoading } = useQuery({
    queryKey: ['admin-permission-users', submittedSearch],
    queryFn: async () => {
      const { data, error } = await getSupabase().rpc('admin_user_directory', {
        search_query: submittedSearch || null,
        role_filter: null,
        status_filter: null,
        sort_by: 'display_name',
        sort_desc: false,
        page_size: 20,
        page_number: 1,
      })
      if (error) throw error
      return (data ?? []) as UserOption[]
    },
  })

  const { data: savedOverrides = [], error: overridesError, isLoading: overridesLoading } = useQuery({
    queryKey: ['admin-user-permission-overrides', selectedUser?.id],
    enabled: Boolean(selectedUser),
    queryFn: async () => {
      if (!selectedUser) return []
      const { data, error } = await getSupabase()
        .from('user_permission_overrides')
        .select('module_key,access_level')
        .eq('user_id', selectedUser.id)
      if (error) throw error
      return data as OverrideRow[]
    },
  })

  const saveOverrides = useMutation({
    mutationFn: async () => {
      if (!selectedUser) throw new Error('Najpierw wybierz konto.')
      const permissionOverrides = Object.fromEntries(
        modules.map(({ key }) => {
          const value = draft[key] ?? savedOverrides.find((row) => row.module_key === key)?.access_level ?? 'inherit'
          return [key, value === 'inherit' ? null : value]
        }),
      )
      const { error } = await getSupabase().rpc('admin_set_user_permission_overrides', {
        target_user_id: selectedUser.id,
        permission_overrides: permissionOverrides,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      setDraft({})
      await queryClient.invalidateQueries({ queryKey: ['admin-user-permission-overrides', selectedUser?.id] })
      toast.success('Zapisano indywidualne uprawnienia.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać uprawnień.'),
  })
  const saveRoleDefaults = useMutation({
    mutationFn: async () => {
      const matrix = Object.fromEntries(appRoles.filter((role) => role !== 'owner').map((role) => [
        role,
        Object.fromEntries(modules.map(({ key }) => [
          key,
          roleDraft.find((row) => row.role === role && row.module_key === key)?.access_level
            ?? getDefaultLevel(roleDefaults, role, key),
        ])),
      ]))
      const { error } = await getSupabase().rpc('admin_set_role_permissions', { permission_matrix: matrix })
      if (error) throw error
    },
    onSuccess: async () => {
      setRoleDraft([])
      await queryClient.invalidateQueries({ queryKey: ['admin-role-permissions'] })
      toast.success('Zapisano domyślne uprawnienia ról.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać domyślnych uprawnień.'),
  })

  const isLockedOwner = selectedUser?.role === 'owner'
  const queryError = roleDefaultsError || usersError || overridesError

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">DOSTĘP I ZABEZPIECZENIA</span><h1>Role i uprawnienia</h1><p className="muted">Dostęp do modułów egzekwują polityki RLS. Domyślne reguły ról są zestawione poniżej.</p></div></div>
    {queryError && <div className="notice error" role="alert">Nie udało się pobrać uprawnień: {queryError.message}</div>}

    <article className="card admin-permissions-card">
      <div className="admin-card-heading"><div><span className="eyebrow">DOMYŚLNE REGUŁY</span><h2>Macierz ról</h2></div></div>
      {defaultsLoading ? <div className="loading-state"><span className="spinner" />Ładowanie macierzy…</div> : <div className="admin-permission-matrix-scroll">
        <table className="admin-permission-matrix">
          <thead><tr><th>Moduł</th>{appRoles.map((role) => <th key={role}>{appRoleLabels[role]}</th>)}</tr></thead>
          <tbody>{modules.map((module) => <tr key={module.key}>
            <th scope="row">{module.label}</th>
            {appRoles.map((role) => {
              const level = roleDraft.find((row) => row.role === role && row.module_key === module.key)?.access_level
                ?? getDefaultLevel(roleDefaults, role, module.key)
              return <td key={role} className={`permission-level ${level}`}>
                {actorRole === 'owner' && role !== 'owner'
                  ? <select aria-label={`${appRoleLabels[role]}: ${module.label}`} value={level} disabled={saveRoleDefaults.isPending} onChange={(event) => {
                    const accessLevel = event.target.value as AccessLevel
                    setRoleDraft((current) => {
                      const exists = current.some((row) => row.role === role && row.module_key === module.key)
                      return exists
                        ? current.map((row) => row.role === role && row.module_key === module.key ? { ...row, access_level: accessLevel } : row)
                        : [...current, { role, module_key: module.key, access_level: accessLevel }]
                    })
                  }}><option value="none">Brak</option><option value="read">Odczyt</option><option value="write">Odczyt i zapis</option></select>
                  : role === 'owner' ? 'Pełny dostęp' : levelLabels[level]}
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>}
      {actorRole === 'owner' && <div className="settings-actions"><button className="button primary" disabled={saveRoleDefaults.isPending || defaultsLoading} onClick={() => saveRoleDefaults.mutate()}>{saveRoleDefaults.isPending ? 'Zapisywanie…' : 'Zapisz domyślne role'}</button></div>}
      <p className="muted admin-permissions-note">Moderator ma wyłącznie dostęp do agregatów. Gość ma odczyt kalendarzy i wydarzeń, a RLS nadal ogranicza go do danych jawnie współdzielonych. Użytkownik zachowuje dostęp do własnych modułów.</p>
    </article>

    <article className="card admin-permissions-card">
      <div className="admin-card-heading"><div><span className="eyebrow">NADPISANIA UŻYTKOWNIKÓW</span><h2>Indywidualny dostęp</h2></div></div>
      <label className="admin-permission-user-search">Znajdź konto
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nazwa, e-mail lub ID" aria-label="Szukaj konta do zmiany uprawnień" />
      </label>
      {usersError && <div className="notice error" role="alert">Nie udało się wyszukać kont: {usersError.message}</div>}
      {usersLoading ? <div className="loading-state"><span className="spinner" />Wyszukiwanie kont…</div> : <label className="admin-permission-user-search">Konto
        <select value={selectedUser?.id ?? ''} onChange={(event) => {
          setSelectedUser(users.find((user) => user.id === event.target.value) ?? null)
          setDraft({})
        }}>
          <option value="">Wybierz konto</option>
          {selectedUser && !users.some((user) => user.id === selectedUser.id) && <option value={selectedUser.id}>{selectedUser.email || selectedUser.display_name} · {appRoleLabels[selectedUser.role]}</option>}
          {users.map((user) => <option key={user.id} value={user.id}>{user.email || user.display_name || user.id} · {appRoleLabels[user.role]}</option>)}
        </select>
      </label>}
      {selectedUser && <>
        <div className="admin-permission-target">
          <strong>{selectedUser.email || selectedUser.display_name || selectedUser.id}</strong>
          <span className={`role-badge ${selectedUser.role}`}>{appRoleLabels[selectedUser.role]}</span>
        </div>
        {isLockedOwner && <div className="notice">Konto OWNER zawsze ma pełny dostęp; nadpisania uprawnień nie mają tu zastosowania.</div>}
        {overridesError && <div className="notice error" role="alert">Nie udało się pobrać nadpisań: {overridesError.message}</div>}
        {overridesLoading ? <div className="loading-state"><span className="spinner" />Ładowanie nadpisań…</div> : <div className="admin-permission-overrides">
          {modules.map((module) => {
            const inherited = getDefaultLevel(roleDefaults, selectedUser.role, module.key)
            return <label className="admin-permission-row" key={module.key}>
              <span><strong>{module.label}</strong><small>Domyślnie: {levelLabels[inherited]}</small></span>
              <select
                aria-label={`Dostęp do modułu: ${module.label}`}
                value={draft[module.key] ?? savedOverrides.find((row) => row.module_key === module.key)?.access_level ?? 'inherit'}
                disabled={isLockedOwner || saveOverrides.isPending}
                onChange={(event) => setDraft((current) => ({ ...current, [module.key]: event.target.value as OverrideLevel }))}
              >
                <option value="inherit">Domyślny dla roli</option>
                <option value="none">Brak dostępu</option>
                <option value="read">Tylko odczyt</option>
                <option value="write">Odczyt i zapis</option>
              </select>
            </label>
          })}
          <div className="settings-actions"><button className="button primary" disabled={isLockedOwner || overridesLoading || Boolean(overridesError) || saveOverrides.isPending} onClick={() => saveOverrides.mutate()}>{saveOverrides.isPending ? 'Zapisywanie…' : 'Zapisz uprawnienia'}</button></div>
        </div>}
      </>}
    </article>
  </section>
}
