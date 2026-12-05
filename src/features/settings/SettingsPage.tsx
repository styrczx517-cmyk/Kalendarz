import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, LogOut, Monitor, Palette, ShieldCheck, UserRound } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getSupabase } from '../../lib/supabase'
import { useUiStore } from '../../stores/ui'
import { appRoleLabels, isAppRole } from '../../types/app'

type Props = { userId: string; email: string; displayName: string }

const profileSchema = z.object({
  displayName: z.string().trim().min(1, 'Wpisz nazwę wyświetlaną.').max(80, 'Nazwa może mieć maksymalnie 80 znaków.'),
})
const passwordSchema = z.object({
  currentPassword: z.string().min(8, 'Wpisz aktualne hasło.'),
  password: z.string().min(8, 'Nowe hasło musi mieć co najmniej 8 znaków.').max(72),
  confirmPassword: z.string(),
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Hasła muszą być identyczne.' })
  }
})

type ProfileForm = z.infer<typeof profileSchema>
type PasswordForm = z.infer<typeof passwordSchema>
const emailSchema = z.object({
  email: z.string().trim().email('Wpisz prawidłowy adres e-mail.'),
})
type EmailForm = z.infer<typeof emailSchema>

export function SettingsPage({ userId, email, displayName }: Props) {
  const queryClient = useQueryClient()
  const dark = useUiStore((state) => state.dark)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const profileForm = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName },
  })
  const passwordForm = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
  })
  const emailForm = useForm<EmailForm>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email },
  })
  const { data: profile } = useQuery({
    queryKey: ['profile', userId],
    queryFn: async () => {
      const { data, error } = await getSupabase()
        .from('profiles')
        .select('display_name,avatar_url,role')
        .eq('id', userId)
        .single()
      if (error) throw error
      return data
    },
  })
  const saveProfile = useMutation({
    mutationFn: async (values: ProfileForm) => {
      const client = getSupabase()
      const [profileResult, authResult] = await Promise.all([
        client.from('profiles').update({ display_name: values.displayName.trim(), updated_at: new Date().toISOString() }).eq('id', userId),
        client.auth.updateUser({ data: { display_name: values.displayName.trim() } }),
      ])
      if (profileResult.error) throw profileResult.error
      if (authResult.error) throw authResult.error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] })
      toast.success('Zapisano dane profilu.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać profilu.'),
  })
  const changePassword = useMutation({
    mutationFn: async (values: PasswordForm) => {
      const client = getSupabase()
      const signIn = await client.auth.signInWithPassword({ email, password: values.currentPassword })
      if (signIn.error) throw new Error('Aktualne hasło jest nieprawidłowe.')
      const { error } = await client.auth.updateUser({ password: values.password })
      if (error) throw error
    },
    onSuccess: () => {
      passwordForm.reset()
      toast.success('Zmieniono hasło.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zmienić hasła.'),
  })
  const changeEmail = useMutation({
    mutationFn: async (values: EmailForm) => {
      const { data, error } = await getSupabase().auth.updateUser({ email: values.email.trim() })
      if (error) throw error
      if (!data.user) throw new Error('Nie udało się rozpocząć zmiany adresu e-mail.')
    },
    onSuccess: () => {
      toast.success('Wysłano link potwierdzający zmianę adresu e-mail.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zmienić adresu e-mail.'),
  })
  async function signOutEverywhere() {
    const { error } = await getSupabase().auth.signOut({ scope: 'global' })
    if (error) toast.error(error.message)
    else toast.success('Wylogowano ze wszystkich urządzeń.')
  }
  async function signOutCurrent() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) toast.error(error.message)
  }

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">DANE I BEZPIECZEŃSTWO</span><h1>Ustawienia konta</h1><p className="muted">Zarządzaj swoim profilem, motywem i sesjami logowania.</p></div></div>
    <div className="settings-layout">
      <div className="settings-main">
        <article className="settings-card card">
          <div className="settings-card-head"><span className="settings-icon"><UserRound size={18} /></span><div><span className="eyebrow">PROFIL PUBLICZNY W APLIKACJI</span><h2>Dane użytkownika</h2></div></div>
          <form className="settings-form" onSubmit={profileForm.handleSubmit((values) => saveProfile.mutate(values))}>
            <div className="profile-identity"><span className="avatar settings-avatar">{(profile?.display_name || displayName || 'U').slice(0, 1).toLocaleUpperCase('pl')}</span><div><strong>{profile?.display_name || displayName}</strong><small>{email}</small></div><span className={`role-badge ${profile?.role ?? 'user'}`}>{profile && isAppRole(profile.role) ? appRoleLabels[profile.role] : 'Użytkownik'}</span></div>
            <label>Nazwa wyświetlana<input autoComplete="name" maxLength={80} {...profileForm.register('displayName')} /></label>
            {profileForm.formState.errors.displayName && <span className="field-error">{profileForm.formState.errors.displayName.message}</span>}
            <div className="settings-actions"><button className="button primary" disabled={saveProfile.isPending}>{saveProfile.isPending ? 'Zapisywanie…' : 'Zapisz profil'}</button></div>
          </form>
        </article>

        <article className="settings-card card">
          <div className="settings-card-head"><span className="settings-icon"><ShieldCheck size={18} /></span><div><span className="eyebrow">ADRES KONTA</span><h2>Adres e-mail</h2></div></div>
          <form className="settings-form" onSubmit={emailForm.handleSubmit((values) => changeEmail.mutate(values))}>
            <label>Nowy adres e-mail<input type="email" autoComplete="email" {...emailForm.register('email')} /></label>
            {emailForm.formState.errors.email && <span className="field-error">{emailForm.formState.errors.email.message}</span>}
            <div className="settings-actions"><button className="button secondary" disabled={changeEmail.isPending}>{changeEmail.isPending ? 'Wysyłanie…' : 'Wyślij potwierdzenie'}</button></div>
          </form>
        </article>

        <article className="settings-card card">
          <div className="settings-card-head"><span className="settings-icon"><KeyRound size={18} /></span><div><span className="eyebrow">BEZPIECZEŃSTWO</span><h2>Zmiana hasła</h2></div></div>
          <form className="settings-form" onSubmit={passwordForm.handleSubmit((values) => changePassword.mutate(values))}>
            <label>Aktualne hasło<input type="password" autoComplete="current-password" {...passwordForm.register('currentPassword')} /></label>
            {passwordForm.formState.errors.currentPassword && <span className="field-error">{passwordForm.formState.errors.currentPassword.message}</span>}
            <div className="form-grid"><label>Nowe hasło<input type="password" autoComplete="new-password" {...passwordForm.register('password')} /></label><label>Powtórz hasło<input type="password" autoComplete="new-password" {...passwordForm.register('confirmPassword')} /></label></div>
            {passwordForm.formState.errors.password && <span className="field-error">{passwordForm.formState.errors.password.message}</span>}
            {passwordForm.formState.errors.confirmPassword && <span className="field-error">{passwordForm.formState.errors.confirmPassword.message}</span>}
            <div className="settings-actions"><button className="button primary" disabled={changePassword.isPending}>{changePassword.isPending ? 'Zmienianie…' : 'Zmień hasło'}</button></div>
          </form>
        </article>
      </div>
      <aside className="settings-side">
        <article className="settings-card card">
          <div className="settings-card-head"><span className="settings-icon"><Palette size={18} /></span><div><span className="eyebrow">WYGLĄD</span><h2>Motyw</h2></div></div>
          <button className="theme-setting" onClick={toggleTheme}><span><strong>{dark ? 'Tryb ciemny' : 'Tryb jasny'}</strong><small>Kliknij, aby przełączyć</small></span><span className={`theme-switch ${dark ? 'on' : ''}`}><i /></span></button>
        </article>
        <article className="settings-card card">
          <div className="settings-card-head"><span className="settings-icon"><Monitor size={18} /></span><div><span className="eyebrow">SESJE</span><h2>Urządzenia</h2></div></div>
          <div className="session-row"><span className="session-status" /><div><strong>To urządzenie</strong><small>Aktywna sesja przeglądarki</small></div></div>
          <div className="settings-session-actions"><button className="button secondary" onClick={() => void signOutCurrent()}><LogOut size={15} />Wyloguj tutaj</button><button className="button danger-ghost" onClick={() => void signOutEverywhere()}><ShieldCheck size={15} />Wyloguj wszędzie</button></div>
        </article>
      </aside>
    </div>
  </section>
}
