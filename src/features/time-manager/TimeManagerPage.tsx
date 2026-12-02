import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { pl } from 'date-fns/locale'
import { Coffee, Pause, Play, RotateCcw, Square, TimerReset } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { getSupabase } from '../../lib/supabase'

type Props = { userId: string }
type TimeSession = {
  id: string
  title: string
  mode: 'stopwatch' | 'pomodoro' | 'countdown'
  started_at: string
  ended_at: string | null
  duration_seconds: number
  planned_seconds: number | null
  completed: boolean
}

export function TimeManagerPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('Sesja skupienia')
  const [mode, setMode] = useState<'stopwatch' | 'pomodoro' | 'countdown'>('pomodoro')
  const [pomodoroMinutes, setPomodoroMinutes] = useState(25)
  const [breakMinutes, setBreakMinutes] = useState(5)
  const [remaining, setRemaining] = useState(25 * 60)
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(false)
  const [sessionStart, setSessionStart] = useState<string | null>(null)
  const [breakMode, setBreakMode] = useState(false)
  const plannedSeconds = mode === 'pomodoro' ? (breakMode ? breakMinutes : pomodoroMinutes) * 60 : remaining
  const { data: sessions = [], isLoading, error } = useQuery({
    queryKey: ['time-sessions', userId],
    queryFn: async () => {
      const { data, error: queryError } = await getSupabase().from('time_sessions').select('*').order('started_at', { ascending: false }).limit(50)
      if (queryError) throw queryError
      return data as TimeSession[]
    },
  })
  const saveSession = useMutation({
    mutationFn: async ({ completed, duration }: { completed: boolean; duration: number }) => {
      if (!sessionStart) return
      const now = new Date().toISOString()
      const { error: saveError } = await getSupabase().from('time_sessions').insert({
        user_id: userId,
        title: title.trim() || 'Sesja skupienia',
        mode,
        started_at: sessionStart,
        ended_at: now,
        duration_seconds: duration,
        planned_seconds: mode === 'pomodoro' ? plannedSeconds : null,
        completed,
      })
      if (saveError) throw saveError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['time-sessions', userId] })
    },
  })

  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      if (mode === 'stopwatch') {
        setElapsed((value) => value + 1)
      } else {
        setRemaining((value) => {
          if (value <= 1) {
            window.clearInterval(timer)
            setRunning(false)
            const duration = mode === 'pomodoro' ? plannedSeconds : elapsed
            saveSession.mutate({ completed: true, duration })
            toast.success(breakMode ? 'Przerwa dobiegła końca.' : 'Sesja skupienia dobiegła końca.')
            if (mode === 'pomodoro' && !breakMode) {
              setBreakMode(true)
              setRemaining(breakMinutes * 60)
            }
            return 0
          }
          return value - 1
        })
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [running, mode, breakMode, breakMinutes, plannedSeconds, elapsed, saveSession, remaining])

  function start() {
    if (!running) {
      setSessionStart(new Date().toISOString())
      setRunning(true)
    }
  }
  function pause() {
    setRunning(false)
  }
  function reset() {
    setRunning(false)
    setElapsed(0)
    setBreakMode(false)
    setRemaining(mode === 'pomodoro' ? pomodoroMinutes * 60 : 25 * 60)
    setSessionStart(null)
  }
  async function stop() {
    setRunning(false)
    const duration = mode === 'stopwatch' ? elapsed : plannedSeconds - remaining
    await saveSession.mutateAsync({ completed: false, duration })
    toast.success('Zapisano zakończoną sesję.')
    reset()
  }
  function changeMode(nextMode: 'stopwatch' | 'pomodoro' | 'countdown') {
    setRunning(false)
    setMode(nextMode)
    setElapsed(0)
    setBreakMode(false)
    setRemaining(nextMode === 'pomodoro' ? pomodoroMinutes * 60 : 25 * 60)
    setSessionStart(null)
  }
  function changePomodoro(minutes: number) {
    setPomodoroMinutes(minutes)
    if (!running && !breakMode) setRemaining(minutes * 60)
  }
  const displaySeconds = mode === 'stopwatch' ? elapsed : remaining
  const display = useMemo(() => {
    const hours = Math.floor(displaySeconds / 3600)
    const minutes = Math.floor((displaySeconds % 3600) / 60)
    const seconds = displaySeconds % 60
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }, [displaySeconds])
  const totalSecondsToday = sessions
    .filter((session) => session.started_at.slice(0, 10) === format(new Date(), 'yyyy-MM-dd'))
    .reduce((sum, session) => sum + session.duration_seconds, 0)
  const completedToday = sessions.filter((session) =>
    session.started_at.slice(0, 10) === format(new Date(), 'yyyy-MM-dd') && session.completed,
  ).length

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">SKUPIENIE I ENERGIA</span><h1>Zarządzanie czasem</h1><p className="muted">Pracuj metodą Pomodoro, mierząc czas i zapamiętując sesje.</p></div></div>
    <div className="time-layout">
      <article className="timer-card card"><div className="timer-tabs" role="tablist" aria-label="Tryb pomiaru"><button role="tab" aria-selected={mode === 'pomodoro'} className={mode === 'pomodoro' ? 'active' : ''} onClick={() => changeMode('pomodoro')}><TimerReset size={14} />Pomodoro</button><button role="tab" aria-selected={mode === 'stopwatch'} className={mode === 'stopwatch' ? 'active' : ''} onClick={() => changeMode('stopwatch')}>Stoper</button><button role="tab" aria-selected={mode === 'countdown'} className={mode === 'countdown' ? 'active' : ''} onClick={() => changeMode('countdown')}>Odliczanie</button></div>
        <div className={`timer-dial ${breakMode ? 'break' : ''}`}><span>{breakMode ? <Coffee size={20} /> : null}{breakMode ? 'Przerwa' : mode === 'stopwatch' ? 'Stoper' : mode === 'pomodoro' ? 'Skupienie' : 'Odliczanie'}</span><strong>{display}</strong><small>{running ? 'sesja trwa' : sessionStart ? 'wstrzymano' : 'gotowy'}</small></div>
        <label className="timer-title">Nazwij sesję<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} /></label>
        {mode === 'pomodoro' && <div className="pomodoro-settings"><label>Skupienie<select value={pomodoroMinutes} disabled={running} onChange={(event) => changePomodoro(Number(event.target.value))}>{[15, 25, 30, 45, 60].map((minutes) => <option value={minutes} key={minutes}>{minutes} min</option>)}</select></label><label>Przerwa<select value={breakMinutes} disabled={running} onChange={(event) => { setBreakMinutes(Number(event.target.value)); if (breakMode) setRemaining(Number(event.target.value) * 60) }}>{[5, 10, 15].map((minutes) => <option value={minutes} key={minutes}>{minutes} min</option>)}</select></label></div>}
        {mode === 'countdown' && <label className="countdown-setting">Odliczaj do<select disabled={running} value={remaining} onChange={(event) => setRemaining(Number(event.target.value))}>{[15, 30, 45, 60, 90, 120].map((minutes) => <option value={minutes * 60} key={minutes}>{minutes} min</option>)}</select></label>}
        <div className="timer-controls">{running ? <button className="button secondary" onClick={pause}><Pause size={17} />Wstrzymaj</button> : <button className="button primary" onClick={start}><Play size={17} />{sessionStart ? 'Kontynuuj' : 'Start'}</button>}<button className="icon-button" aria-label="Resetuj timer" title="Resetuj" onClick={reset}><RotateCcw size={17} /></button>{sessionStart && <button className="icon-button timer-stop" aria-label="Zakończ i zapisz sesję" title="Zakończ i zapisz" onClick={() => void stop()}><Square size={15} /></button>}</div>
      </article>
      <aside className="time-summary card"><div><span className="eyebrow">DZISIAJ</span><h2>Podsumowanie</h2></div><div className="time-summary-grid"><article><strong>{Math.floor(totalSecondsToday / 60)}<small> min</small></strong><span>Skupienie</span></article><article><strong>{completedToday}</strong><span>Ukończone sesje</span></article></div><div className="time-history"><div className="project-detail-section-title"><span>Historia sesji</span><b>{sessions.length}</b></div>{isLoading ? <div className="loading-state"><span className="spinner" /></div> : sessions.map((session) => <article className="time-history-row" key={session.id}><span className={session.completed ? 'completed' : ''}>{session.mode === 'pomodoro' ? <TimerReset size={14} /> : <TimerReset size={14} />}</span><div><strong>{session.title}</strong><small>{format(new Date(session.started_at), 'd MMM · HH:mm', { locale: pl })}</small></div><b>{Math.floor(session.duration_seconds / 60)} min</b></article>)}{error && <div className="notice error" role="alert">{error.message}</div>} {!sessions.length && !isLoading && <div className="time-history-empty">Pierwsza sesja pojawi się tutaj.</div>}</div></aside>
    </div>
  </section>
}
