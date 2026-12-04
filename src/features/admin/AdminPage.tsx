import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Crown, Search, ShieldCheck, UserRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { getSupabase } from '../../lib/supabase'

type Profile = {
  id: string
  display_name: string
  email: string | null
  role: 'user' | 'admin'
  created_at: string
  avatar_url: string | null
}

export function AdminPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const { data: profiles = [], isLoading, error } = useQuery({
    queryKey: ['admin-profiles'],
    queryFn: async () => {
      const { data, error: queryError } = await getSupabase().rpc('admin_list_profiles')
      if (queryError) throw queryError
      return data as Profile[]
    },
  })
  const changeRole = useMutation({
    mutationFn: async ({ profile, role }: { profile: Profile; role: 'user' | 'admin' }) => {
      const { error: updateError } = await getSupabase()
        .from('profiles')
        .update({ role })
        .eq('id', profile.id)
      if (updateError) throw updateError
    },
    onSuccess: async (_value, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-profiles'] })
      toast.success(variables.role === 'admin' ? 'Nadajono rolę administratora.' : 'Usunięto uprawnienia administratora.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zmienić roli.'),
  })
  const visibleProfiles = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pl')
    if (!term) return profiles
    return profiles.filter((profile) =>
      profile.display_name.toLocaleLowerCase('pl').includes(term) ||
      profile.email?.toLocaleLowerCase('pl').includes(term) ||
      profile.id.toLocaleLowerCase().includes(term),
    )
  }, [profiles, search])
  const adminCount = profiles.filter((profile) => profile.role === 'admin').length

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">UPRAWNIENIA I BEZPIECZEŃSTWO</span><h1>Panel administratora</h1><p className="muted">Zarządzaj rolami kont zarejestrowanych w aplikacji.</p></div></div>
    <div className="admin-stats">
      <article className="stat-card card"><span className="stat-icon violet"><UserRound size={18} /></span><span className="stat-label">Wszyscy użytkownicy</span><strong>{profiles.length}</strong></article>
      <article className="stat-card card"><span className="stat-icon amber"><Crown size={18} /></span><span className="stat-label">Administratorzy</span><strong>{adminCount}</strong></article>
      <article className="stat-card card"><span className="stat-icon green"><ShieldCheck size={18} /></span><span className="stat-label">Chronione dane</span><strong>RLS</strong></article>
    </div>
    <div className="collection-controls card"><div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj po nazwie lub ID…" aria-label="Szukaj użytkowników" /></div></div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie użytkowników…</div> : <div className="admin-users card">
      <div className="admin-table-head"><span>Użytkownik i e-mail</span><span>Rola</span><span>Zarejestrowano</span><span /></div>
      {visibleProfiles.map((profile) => <div className="admin-table-row" key={profile.id}>
        <div className="admin-user"><span className="avatar">{(profile.display_name || 'U').slice(0, 1).toLocaleUpperCase('pl')}</span><span><strong>{profile.display_name || 'Użytkownik bez nazwy'}</strong><small className="admin-user-email">{profile.email || 'Brak adresu e-mail'}</small><small className="admin-user-id">{profile.id}</small></span></div>
        <span className={`role-badge ${profile.role}`}>{profile.role === 'admin' ? <Crown size={12} /> : <UserRound size={12} />}{profile.role === 'admin' ? 'Administrator' : 'Użytkownik'}</span>
        <time>{new Date(profile.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
        <select
          className="role-select"
          aria-label={`Zmień rolę: ${profile.display_name || profile.id}`}
          value={profile.role}
          disabled={changeRole.isPending}
          onChange={(event) => changeRole.mutate({ profile, role: event.target.value as 'user' | 'admin' })}
        >
          <option value="user">Użytkownik</option>
          <option value="admin">Administrator</option>
        </select>
      </div>)}
      {!visibleProfiles.length && <div className="admin-empty">Brak użytkowników pasujących do wyszukiwania.</div>}
    </div>}
  </section>
}
