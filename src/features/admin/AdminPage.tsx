import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ChevronLeft, ChevronRight, Crown, Eye, KeyRound, Search, UserRound, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { getSupabase } from '../../lib/supabase'
import { appRoleLabels, appRoles } from '../../types/app'
import type { AppRole } from '../../types/app'

type AccountStatus = 'active' | 'pending' | 'blocked'
type UserSort = 'created_at' | 'display_name' | 'last_sign_in_at'
type Profile = {
  id: string
  display_name: string
  email: string | null
  role: AppRole
  created_at: string
  avatar_url: string | null
  last_sign_in_at: string | null
  account_status: AccountStatus
  email_verified: boolean
  event_count: number
  task_count: number
  note_count: number
  total_count: number
}

export function AdminUsersPage({ actorRole }: { actorRole: 'owner' | 'admin' }) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | AppRole>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all')
  const [sortBy, setSortBy] = useState<UserSort>('created_at')
  const [sortDesc, setSortDesc] = useState(true)
  const [page, setPage] = useState(1)
  const [detailsTarget, setDetailsTarget] = useState<Profile | null>(null)
  const [verificationTarget, setVerificationTarget] = useState<Profile | null>(null)
  const [passwordTarget, setPasswordTarget] = useState<Profile | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSubmittedSearch(search.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])
  const { data: profiles = [], isLoading, error } = useQuery({
    queryKey: ['admin-user-directory', submittedSearch, roleFilter, statusFilter, sortBy, sortDesc, page],
    queryFn: async () => {
      const { data, error: queryError } = await getSupabase().rpc('admin_user_directory', {
        search_query: submittedSearch || null,
        role_filter: roleFilter === 'all' ? null : roleFilter,
        status_filter: statusFilter === 'all' ? null : statusFilter,
        sort_by: sortBy,
        sort_desc: sortDesc,
        page_size: 25,
        page_number: page,
      })
      if (queryError) throw queryError
      return data as Profile[]
    },
  })
  const changeRole = useMutation({
    mutationFn: async ({ profile, role }: { profile: Profile; role: AppRole }) => {
      const { error: updateError } = await getSupabase()
        .from('profiles')
        .update({ role })
        .eq('id', profile.id)
      if (updateError) throw updateError
    },
    onSuccess: async (_value, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-user-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] }),
      ])
      toast.success(`Zmieniono rolę na: ${appRoleLabels[variables.role]}.`)
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zmienić roli.'),
  })
  const changeUserPassword = useMutation({
    mutationFn: async ({ profile, password }: { profile: Profile; password: string }) => {
      const { data, error: functionError } = await getSupabase().functions.invoke('admin-set-user-password', {
        body: { targetUserId: profile.id, password },
      })
      if (functionError) {
        if (functionError.context instanceof Response) {
          const responseBody: unknown = await functionError.context.clone().json()
          if (responseBody && typeof responseBody === 'object' && 'error' in responseBody && typeof responseBody.error === 'string') {
            throw new Error(responseBody.error)
          }
        }
        throw functionError
      }
      if (!data?.success) throw new Error('Serwer nie potwierdził zmiany hasła.')
    },
    onSuccess: (_value, variables) => {
      setTemporaryPassword('')
      setConfirmPassword('')
      setPasswordTarget(null)
      toast.success(`Ustawiono hasło dla konta ${variables.profile.email ?? variables.profile.display_name}. Przekaż je użytkownikowi bezpiecznym kanałem.`)
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zmienić hasła.'),
  })
  const confirmUserEmail = useMutation({
    mutationFn: async (profile: Profile) => {
      const { data, error: functionError } = await getSupabase().functions.invoke('admin-confirm-user-email', {
        body: { targetUserId: profile.id },
      })
      if (functionError) {
        if (functionError.context instanceof Response) {
          const responseBody: unknown = await functionError.context.clone().json()
          if (responseBody && typeof responseBody === 'object' && 'error' in responseBody && typeof responseBody.error === 'string') {
            throw new Error(responseBody.error)
          }
        }
        throw functionError
      }
      if (!data?.success) throw new Error('Serwer nie potwierdził weryfikacji adresu e-mail.')
      return { alreadyVerified: Boolean(data.alreadyVerified) }
    },
    onSuccess: async (result, profile) => {
      setVerificationTarget(null)
      setDetailsTarget((current) => current?.id === profile.id
        ? { ...current, email_verified: true, account_status: current.account_status === 'pending' ? 'active' : current.account_status }
        : current)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-user-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] }),
      ])
      toast.success(result.alreadyVerified ? 'Adres e-mail był już potwierdzony.' : 'Potwierdzono adres e-mail użytkownika.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się potwierdzić adresu e-mail.'),
  })
  const resendUserEmail = useMutation({
    mutationFn: async (profile: Profile) => {
      const { data, error: functionError } = await getSupabase().functions.invoke('admin-confirm-user-email', {
        body: { targetUserId: profile.id, action: 'resend' },
      })
      if (functionError) {
        if (functionError.context instanceof Response) {
          const responseBody: unknown = await functionError.context.clone().json()
          if (responseBody && typeof responseBody === 'object' && 'error' in responseBody && typeof responseBody.error === 'string') {
            throw new Error(responseBody.error)
          }
        }
        throw functionError
      }
      if (!data?.success) throw new Error('Serwer nie potwierdził wysłania nowego linku weryfikacyjnego.')
      return { verificationRevoked: Boolean(data.verificationRevoked) }
    },
    onSuccess: async (result, profile) => {
      setVerificationTarget(null)
      setDetailsTarget((current) => current?.id === profile.id
        ? { ...current, email_verified: false, account_status: current.account_status === 'active' ? 'pending' : current.account_status }
        : current)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-user-directory'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard-summary'] }),
      ])
      toast.success(result.verificationRevoked
        ? 'Cofnięto potwierdzenie i wysłano nowy link weryfikacyjny.'
        : 'Wysłano ponownie link weryfikacyjny.')
    },
    onError: async (reason) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-user-directory'] })
      toast.error(reason instanceof Error ? reason.message : 'Nie udało się wysłać nowego linku weryfikacyjnego.')
    },
  })
  const verificationPending = confirmUserEmail.isPending || resendUserEmail.isPending
  const totalCount = profiles[0]?.total_count ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / 25))
  function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!passwordTarget) return
    if (temporaryPassword.length < 12 || temporaryPassword.length > 72) {
      toast.error('Hasło musi mieć od 12 do 72 znaków.')
      return
    }
    if (temporaryPassword !== confirmPassword) {
      toast.error('Wpisane hasła nie są identyczne.')
      return
    }
    changeUserPassword.mutate({ profile: passwordTarget, password: temporaryPassword })
  }
  function openEmailVerification(profile: Profile) {
    if (!profile.email || (actorRole !== 'owner' && profile.role === 'owner')) return
    setVerificationTarget(profile)
  }

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">KONTA I DOSTĘP</span><h1>Użytkownicy</h1><p className="muted">Zarządzaj rolami i dostępem do kont zarejestrowanych w aplikacji.</p></div></div>
    <div className="admin-user-controls card">
      <div className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Szukaj po nazwie, e-mailu lub ID…" aria-label="Szukaj użytkowników" /></div>
      <label className="admin-filter-label">Rola<select value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value as typeof roleFilter); setPage(1) }}><option value="all">Wszystkie</option>{appRoles.map((role) => <option key={role} value={role}>{appRoleLabels[role]}</option>)}</select></label>
      <label className="admin-filter-label">Status<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as typeof statusFilter); setPage(1) }}><option value="all">Wszystkie</option><option value="active">Aktywne</option><option value="pending">Oczekujące</option><option value="blocked">Zablokowane</option></select></label>
      <label className="admin-filter-label">Sortuj<select value={sortBy} onChange={(event) => setSortBy(event.target.value as UserSort)}><option value="created_at">Data rejestracji</option><option value="display_name">Nazwa</option><option value="last_sign_in_at">Ostatnie logowanie</option></select></label>
      <button className="icon-button admin-sort-order" type="button" aria-label={sortDesc ? 'Sortowanie malejące; zmień na rosnące' : 'Sortowanie rosnące; zmień na malejące'} title={sortDesc ? 'Malejąco' : 'Rosnąco'} onClick={() => setSortDesc((value) => !value)}>{sortDesc ? '↓' : '↑'}</button>
    </div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie użytkowników…</div> : <div className="admin-users card">
      <div className="admin-table-head"><span>Użytkownik i e-mail</span><span>Status</span><span>Weryfikacja e-mail</span><span>Rola</span><span>Zarejestrowano</span><span>Ostatnie logowanie</span><span>W / Z / N</span><span>Zmień rolę</span><span>Akcje</span></div>
      {profiles.map((profile) => <div className="admin-table-row" key={profile.id}>
        <div className="admin-user"><span className="avatar">{(profile.display_name || 'U').slice(0, 1).toLocaleUpperCase('pl')}</span><span><strong>{profile.display_name || 'Użytkownik bez nazwy'}</strong><small className="admin-user-email">{profile.email || 'Brak adresu e-mail'}</small><small className="admin-user-id">{profile.id}</small></span></div>
        <span className={`account-status ${profile.account_status}`}>{profile.account_status === 'active' ? 'Aktywne' : profile.account_status === 'blocked' ? 'Zablokowane' : 'Oczekujące'}</span>
        <span className={`email-verification-status ${profile.email_verified ? 'verified' : 'unverified'}`}>{profile.email_verified ? 'Potwierdzony' : 'Niepotwierdzony'}</span>
        <span className={`role-badge ${profile.role}`}>{profile.role === 'owner' || profile.role === 'admin' ? <Crown size={12} /> : <UserRound size={12} />}{appRoleLabels[profile.role]}</span>
        <time>{new Date(profile.created_at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}</time>
        <time>{profile.last_sign_in_at ? new Date(profile.last_sign_in_at).toLocaleString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Nigdy'}</time>
        <span className="admin-user-record-counts" aria-label={`${profile.event_count} wydarzeń, ${profile.task_count} zadań, ${profile.note_count} notatek`}>
          <span title="Wydarzenia">W {profile.event_count}</span><span title="Zadania">Z {profile.task_count}</span><span title="Notatki">N {profile.note_count}</span>
        </span>
        <select
          className="role-select"
          aria-label={`Zmień rolę: ${profile.display_name || profile.id}`}
          value={profile.role}
          disabled={changeRole.isPending || (actorRole !== 'owner' && profile.role === 'owner')}
          onChange={(event) => {
            const role = event.target.value as AppRole
            if (role !== profile.role && window.confirm(`Czy na pewno zmienić rolę konta ${profile.email || profile.display_name} na ${appRoleLabels[role]}?`)) {
              changeRole.mutate({ profile, role })
            }
          }}
        >
          {appRoles.map((role) => <option key={role} value={role} disabled={role === 'owner' && actorRole !== 'owner'}>{appRoleLabels[role]}</option>)}
        </select>
        <span className="admin-row-actions">
          {profile.email && (actorRole === 'owner' || profile.role !== 'owner') && <button
            className="button secondary admin-password-button"
            type="button"
            disabled={verificationPending}
            aria-label={`Zarządzaj weryfikacją e-mail: ${profile.email}`}
            onClick={() => openEmailVerification(profile)}
          ><CheckCircle2 size={14} />Weryfikacja</button>}
          <button className="button secondary admin-password-button" type="button" aria-label={`Szczegóły konta: ${profile.email || profile.display_name || profile.id}`} onClick={() => setDetailsTarget(profile)}><Eye size={14} />Szczegóły</button>
          <button className="button secondary admin-password-button" type="button" disabled={actorRole !== 'owner' && profile.role === 'owner'} aria-label={`Ustaw hasło tymczasowe: ${profile.email || profile.display_name || profile.id}`} onClick={() => {
            setPasswordTarget(profile)
            setTemporaryPassword('')
            setConfirmPassword('')
          }}><KeyRound size={14} />Hasło</button>
        </span>
      </div>)}
      {!profiles.length && <div className="admin-empty">Brak użytkowników pasujących do filtrów.</div>}
      <div className="admin-pagination">
        <span>{totalCount.toLocaleString('pl-PL')} kont · strona {page} z {totalPages}</span>
        <div><button className="button secondary" type="button" aria-label="Poprzednia strona" disabled={page <= 1 || isLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} />Wstecz</button><button className="button secondary" type="button" aria-label="Następna strona" disabled={page >= totalPages || isLoading} onClick={() => setPage((value) => value + 1)}>Dalej<ChevronRight size={15} /></button></div>
      </div>
    </div>}
    {verificationTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !verificationPending) setVerificationTarget(null)
    }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="admin-email-verification-title">
        <div className="modal-head">
          <div><span className="eyebrow">WERYFIKACJA E-MAIL</span><h2 id="admin-email-verification-title">{verificationTarget.email_verified ? 'Poproś o ponowną weryfikację' : 'Weryfikacja adresu e-mail'}</h2></div>
          <button className="icon-button" type="button" aria-label="Zamknij" disabled={verificationPending} onClick={() => setVerificationTarget(null)}><X size={18} /></button>
        </div>
        <div className="modal-form">
          <p className="muted">
            Konto: <strong>{verificationTarget.email}</strong>. {verificationTarget.email_verified
              ? 'Wysłanie nowego linku cofnie obecne potwierdzenie. Aktywne sesje użytkownika nie zostaną automatycznie wylogowane.'
              : 'Możesz wysłać nowy link do potwierdzenia albo oznaczyć adres jako zweryfikowany ręcznie.'}
          </p>
          <div className="modal-actions">
            <button
              className="button primary"
              type="button"
              disabled={verificationPending}
              onClick={() => resendUserEmail.mutate(verificationTarget)}
            >
              <CheckCircle2 size={15} />
              {resendUserEmail.isPending ? 'Wysyłanie…' : verificationTarget.email_verified ? 'Unieważnij i wyślij link' : 'Wyślij link ponownie'}
            </button>
            {!verificationTarget.email_verified && <button
              className="button secondary"
              type="button"
              disabled={verificationPending}
              onClick={() => confirmUserEmail.mutate(verificationTarget)}
            >{confirmUserEmail.isPending ? 'Potwierdzanie…' : 'Potwierdź ręcznie'}</button>}
            <button className="button secondary" type="button" disabled={verificationPending} onClick={() => setVerificationTarget(null)}>Anuluj</button>
          </div>
        </div>
      </div>
    </div>}
    {detailsTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsTarget(null) }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="admin-user-details-title">
        <div className="modal-head"><div><span className="eyebrow">KONTO UŻYTKOWNIKA</span><h2 id="admin-user-details-title">{detailsTarget.display_name || 'Użytkownik bez nazwy'}</h2></div><button className="icon-button" type="button" aria-label="Zamknij szczegóły" onClick={() => setDetailsTarget(null)}><X size={18} /></button></div>
        <dl className="admin-user-details">
          <div><dt>Adres e-mail</dt><dd>{detailsTarget.email || 'Brak adresu e-mail'}</dd></div>
          <div><dt>ID konta</dt><dd>{detailsTarget.id}</dd></div>
          <div><dt>Rola</dt><dd>{appRoleLabels[detailsTarget.role]}</dd></div>
          <div><dt>Status</dt><dd>{detailsTarget.account_status === 'active' ? 'Aktywne' : detailsTarget.account_status === 'blocked' ? 'Zablokowane' : 'Oczekujące'}</dd></div>
          <div><dt>Weryfikacja e-mail</dt><dd>{detailsTarget.email_verified ? 'Adres potwierdzony' : 'Adres niepotwierdzony'}</dd></div>
          <div><dt>Data rejestracji</dt><dd>{new Date(detailsTarget.created_at).toLocaleString('pl-PL')}</dd></div>
          <div><dt>Ostatnie logowanie</dt><dd>{detailsTarget.last_sign_in_at ? new Date(detailsTarget.last_sign_in_at).toLocaleString('pl-PL') : 'Brak zarejestrowanego logowania'}</dd></div>
          <div><dt>Wydarzenia / zadania / notatki</dt><dd>{detailsTarget.event_count} / {detailsTarget.task_count} / {detailsTarget.note_count}</dd></div>
        </dl>
      </div>
    </div>}
    {passwordTarget && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !changeUserPassword.isPending) setPasswordTarget(null)
    }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="admin-password-title">
        <div className="modal-head">
          <div><span className="eyebrow">ZARZĄDZANIE DOSTĘPEM</span><h2 id="admin-password-title">Ustaw hasło tymczasowe</h2></div>
          <button className="icon-button" type="button" aria-label="Zamknij" disabled={changeUserPassword.isPending} onClick={() => setPasswordTarget(null)}><X size={18} /></button>
        </div>
        <form className="modal-form" onSubmit={submitPasswordChange}>
          <p className="muted">Konto: <strong>{passwordTarget.email || passwordTarget.display_name || passwordTarget.id}</strong>. Użytkownik nie zostanie automatycznie wylogowany. Przekaż nowe hasło bezpiecznym kanałem; po zalogowaniu zalecana jest jego zmiana.</p>
          <label>Nowe hasło tymczasowe
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
              value={temporaryPassword}
              onChange={(event) => setTemporaryPassword(event.target.value)}
            />
          </label>
          <label>Powtórz hasło
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>
          <div className="modal-actions">
            <button className="button primary" disabled={changeUserPassword.isPending}>
              {changeUserPassword.isPending ? 'Ustawianie…' : 'Ustaw hasło'}
            </button>
            <button className="button secondary" type="button" disabled={changeUserPassword.isPending} onClick={() => setPasswordTarget(null)}>Anuluj</button>
          </div>
        </form>
      </div>
    </div>}
  </section>
}
