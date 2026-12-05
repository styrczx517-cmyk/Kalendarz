import { useState, type FormEvent } from 'react'
import { CalendarDays, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import { getSupabase } from '../lib/supabase'

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const client = getSupabase()
      if (mode === 'signup') {
        const { error: authError } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        if (authError) throw authError
        setMessage('Sprawdź swoją skrzynkę — wysłaliśmy link potwierdzający adres e-mail.')
      } else if (mode === 'reset') {
        const { error: authError } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (authError) throw authError
        setMessage('Jeśli konto istnieje, otrzymasz wiadomość z linkiem do zmiany hasła.')
      } else {
        const { error: authError } = await client.auth.signInWithPassword({ email, password })
        if (authError) throw authError
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Nie udało się wykonać operacji.')
    } finally {
      setBusy(false)
    }
  }

  const heading = mode === 'signup' ? 'Utwórz konto' : mode === 'reset' ? 'Odzyskaj dostęp' : 'Witaj ponownie'

  return (
    <main className="auth-page">
      <section className="auth-aside">
        <div className="brand-lockup"><span className="brand-mark"><CalendarDays size={21} /></span><span>private<span className="brand-light">calendar</span></span></div>
        <div className="auth-pitch">
          <span className="eyebrow"><Sparkles size={14} /> TWOJA PRZESTRZEŃ. TWÓJ RYTM.</span>
          <h1>Więcej spokoju.<br /><em>Mniej chaosu.</em></h1>
          <p>Wszystko, co ważne, w jednym bezpiecznym miejscu. Kalendarz, plany i myśli — tylko dla Ciebie.</p>
        </div>
        <div className="auth-aside-foot">PRYWATNOŚĆ JEST STANDARDem <span>·</span> EUROPE/WARSAW</div>
      </section>
      <section className="auth-panel">
        <div className="auth-form-wrap">
          <span className="eyebrow">{mode === 'signup' ? 'ZACZNIJ BEZPŁATNIE' : 'TWOJE CENTRUM PLANOWANIA'}</span>
          <h2>{heading}</h2>
          <p className="muted">{mode === 'login' ? 'Zaloguj się, aby otworzyć swój kalendarz.' : mode === 'reset' ? 'Podaj adres e-mail przypisany do konta.' : 'Utwórz konto i uporządkuj swój czas.'}</p>
          <form onSubmit={submit} className="auth-form">
            {mode === 'signup' && <label>Imię<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jak mamy się do Ciebie zwracać?" required /></label>}
            <label>Adres e-mail<span className="input-icon"><Mail size={16} /><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ty@przyklad.pl" required /></span></label>
            {mode !== 'reset' && <label>Hasło<span className="input-icon"><LockKeyhole size={16} /><input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Minimum 8 znaków" required /></span></label>}
            {error && <div className="notice error" role="alert">{error}</div>}
            {message && <div className="notice success" role="status">{message}</div>}
            <button className="button primary wide" disabled={busy}>{busy ? 'Chwileczkę…' : mode === 'signup' ? 'Utwórz konto' : mode === 'reset' ? 'Wyślij link' : 'Zaloguj się'}<span aria-hidden="true">→</span></button>
          </form>
          {mode === 'login' && <button className="text-button centered" onClick={() => { setMode('reset'); setMessage(''); setError('') }}>Nie pamiętasz hasła?</button>}
          <div className="auth-switch">{mode === 'signup' ? 'Masz już konto?' : mode === 'reset' ? 'Pamiętasz hasło?' : 'Nie masz jeszcze konta?'} <button className="text-button" onClick={() => { setMode(mode === 'signup' || mode === 'reset' ? 'login' : 'signup'); setMessage(''); setError('') }}>{mode === 'signup' || mode === 'reset' ? 'Zaloguj się' : 'Utwórz konto'}</button></div>
          <p className="privacy-note"><LockKeyhole size={13} /> Twoje prywatne dane są chronione i widoczne wyłącznie dla Ciebie.</p>
        </div>
      </section>
    </main>
  )
}
