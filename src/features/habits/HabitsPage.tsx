import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { eachDayOfInterval, format, isAfter, parseISO, startOfWeek, subDays } from 'date-fns'
import { pl } from 'date-fns/locale'
import { Archive, Check, Flame, Plus, Target, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getSupabase } from '../../lib/supabase'
import { getPendingHabitLogs, isNetworkFailure, removePendingHabitLog, savePendingHabitLog } from '../../lib/offlineDb'
import { getWarsawDate } from '../../utils/dates'
import { getHabitStreak, mergeHabitLogs } from './habitUtils'

type Props = { userId: string }
type Habit = {
  id: string
  title: string
  description: string | null
  frequency: 'daily' | 'weekly'
  target_per_week: number
  color: string
}
type HabitLog = { id: string; habit_id: string; log_date: string; completed: boolean }
type HabitData = { habits: Habit[]; logs: HabitLog[] }

const habitSchema = z.object({
  title: z.string().trim().min(1, 'Wpisz nazwę nawyku.').max(100, 'Nazwa może mieć maksymalnie 100 znaków.'),
  description: z.string().trim().max(300, 'Opis może mieć maksymalnie 300 znaków.'),
  frequency: z.enum(['daily', 'weekly']),
  target_per_week: z.number().int().min(1).max(7),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
})
type HabitForm = z.infer<typeof habitSchema>

const colors = ['#7667e8', '#319c78', '#d18a32', '#cf6888', '#4689d8']
const today = () => getWarsawDate()
const dateLabel = (date: Date) => format(date, 'EEEEE', { locale: pl }).toLocaleUpperCase('pl')

export function HabitsPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Habit | null>(null)
  const day = today()
  const days = useMemo(() => eachDayOfInterval({ start: subDays(parseISO(day), 6), end: parseISO(day) }), [day])
  const { data, isLoading, error } = useQuery({
    queryKey: ['habits', userId],
    queryFn: async (): Promise<HabitData> => {
      const [habitsResult, logsResult] = await Promise.all([
        getSupabase().from('habits').select('*').is('archived_at', null).order('created_at'),
        getSupabase().from('habit_logs').select('id,habit_id,log_date,completed').gte('log_date', format(subDays(parseISO(day), 365), 'yyyy-MM-dd')).lte('log_date', day),
      ])
      if (habitsResult.error) throw habitsResult.error
      if (logsResult.error) throw logsResult.error
      const pending = await getPendingHabitLogs(userId)
      return {
        habits: habitsResult.data as Habit[],
        logs: mergeHabitLogs(logsResult.data as HabitLog[], pending),
      }
    },
  })
  const form = useForm<HabitForm>({
    resolver: zodResolver(habitSchema),
    defaultValues: { title: '', description: '', frequency: 'daily', target_per_week: 7, color: colors[0] },
  })
  const frequency = useWatch({ control: form.control, name: 'frequency' })
  const selectedColor = useWatch({ control: form.control, name: 'color' })
  const save = useMutation({
    mutationFn: async (values: HabitForm) => {
      const payload = {
        title: values.title.trim(),
        description: values.description.trim() || null,
        frequency: values.frequency,
        target_per_week: values.frequency === 'daily' ? 7 : values.target_per_week,
        color: values.color,
        updated_at: new Date().toISOString(),
      }
      const result = editing
        ? await getSupabase().from('habits').update(payload).eq('id', editing.id)
        : await getSupabase().from('habits').insert({ ...payload, user_id: userId })
      if (result.error) throw result.error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['habits', userId] })
      toast.success(editing ? 'Zapisano zmiany nawyku.' : 'Dodano nowy nawyk.')
      form.reset({ title: '', description: '', frequency: 'daily', target_per_week: 7, color: colors[0] })
      setEditing(null)
      setDialogOpen(false)
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać nawyku.'),
  })
  const mark = useMutation({
    mutationFn: async ({ habitId, date, completed }: { habitId: string; date: string; completed: boolean }) => {
      const nextValue = !completed
      if (!navigator.onLine) {
        await savePendingHabitLog({ user_id: userId, habit_id: habitId, log_date: date, completed: nextValue })
        return true
      }
      const { error: saveError } = await getSupabase().from('habit_logs').upsert({
        habit_id: habitId,
        user_id: userId,
        log_date: date,
        completed: nextValue,
      }, { onConflict: 'habit_id,log_date' })
      if (saveError) {
        if (isNetworkFailure(saveError)) {
          await savePendingHabitLog({ user_id: userId, habit_id: habitId, log_date: date, completed: nextValue })
          return true
        }
        throw saveError
      }
      await removePendingHabitLog({ user_id: userId, habit_id: habitId, log_date: date })
      return false
    },
    onSuccess: (queued) => {
      if (queued) toast.info('Zapisano lokalnie. Postęp zsynchronizuje się po przywróceniu połączenia.')
      void queryClient.invalidateQueries({ queryKey: ['habits', userId] })
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać postępu.'),
  })
  const archive = useMutation({
    mutationFn: async (habitId: string) => {
      const { error: archiveError } = await getSupabase().from('habits').update({ archived_at: new Date().toISOString() }).eq('id', habitId)
      if (archiveError) throw archiveError
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['habits', userId] })
      toast.success('Nawyk przeniesiono do archiwum.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zarchiwizować nawyku.'),
  })
  useEffect(() => {
    let active = true
    async function syncPendingLogs() {
      try {
        const pending = await getPendingHabitLogs(userId)
        let changed = false
        for (const log of pending) {
          const { error: syncError } = await getSupabase().from('habit_logs').upsert({
            habit_id: log.habit_id,
            user_id: log.user_id,
            log_date: log.log_date,
            completed: log.completed,
          }, { onConflict: 'habit_id,log_date' })
          if (syncError) {
            if (!isNetworkFailure(syncError) && active) toast.error(`Nie udało się zsynchronizować postępu: ${syncError.message}`)
            return
          }
          const latest = (await getPendingHabitLogs(userId)).find((item) => item.id === log.id)
          if (latest?.queued_at === log.queued_at) {
            await removePendingHabitLog(log)
            changed = true
          }
        }
        if (changed && active) void queryClient.invalidateQueries({ queryKey: ['habits', userId] })
      } catch (reason) {
        if (active) toast.error(reason instanceof Error ? `Błąd synchronizacji offline: ${reason.message}` : 'Nie udało się zsynchronizować zmian offline.')
      }
    }
    const handleOnline = () => { void syncPendingLogs() }
    window.addEventListener('online', handleOnline)
    if (navigator.onLine) handleOnline()
    return () => {
      active = false
      window.removeEventListener('online', handleOnline)
    }
  }, [queryClient, userId])

  function openCreate() {
    setEditing(null)
    form.reset({ title: '', description: '', frequency: 'daily', target_per_week: 7, color: colors[0] })
    setDialogOpen(true)
  }
  function openEdit(habit: Habit) {
    setEditing(habit)
    form.reset({
      title: habit.title,
      description: habit.description ?? '',
      frequency: habit.frequency,
      target_per_week: habit.target_per_week,
      color: habit.color,
    })
    setDialogOpen(true)
  }
  function submit(values: HabitForm) {
    save.mutate(values)
  }

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">MAŁE KROKI, WIELKA ZMIANA</span><h1>Nawyki</h1><p className="muted">Buduj regularność we własnym tempie — bez oceniania.</p></div><button className="button primary" onClick={openCreate}><Plus size={17} />Nowy nawyk</button></div>
    <div className="habit-week card"><div className="habit-week-heading"><div><span className="eyebrow">OSTATNIE 7 DNI</span><h2>Twój rytm</h2></div><span className="week-range">{format(days[0], 'd MMM', { locale: pl })} – {format(days[6], 'd MMM', { locale: pl })}</span></div><div className="habit-week-days"><span className="week-spacer" />{days.map((date) => <div className={`week-day ${format(date, 'yyyy-MM-dd') === day ? 'today' : ''}`} key={date.toISOString()}><span>{dateLabel(date)}</span><strong>{format(date, 'd')}</strong></div>)}</div></div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie nawyków…</div> : data?.habits.length ? <div className="habit-list">{data.habits.map((habit) => {
      const habitLogs = data.logs.filter((log) => log.habit_id === habit.id)
      const completedToday = habitLogs.some((log) => log.log_date === day && log.completed)
      const weekStart = format(startOfWeek(parseISO(day), { weekStartsOn: 1 }), 'yyyy-MM-dd')
      const weeklyCount = habitLogs.filter((log) => log.completed && log.log_date >= weekStart && log.log_date <= day).length
      const goal = habit.frequency === 'daily' ? 7 : habit.target_per_week
      const progress = Math.min(100, Math.round(weeklyCount / goal * 100))
      const streak = getHabitStreak(data.logs, habit.id, day)
      return <article className={`habit-card card ${completedToday ? 'habit-done' : ''}`} key={habit.id}>
        <div className="habit-main"><button className={`habit-complete ${completedToday ? 'checked' : ''}`} aria-label={completedToday ? `Cofnij dzisiejszy nawyk: ${habit.title}` : `Oznacz dzisiejszy nawyk jako wykonany: ${habit.title}`} onClick={() => mark.mutate({ habitId: habit.id, date: day, completed: completedToday })}><Check size={18} /></button><button className="habit-name" onClick={() => openEdit(habit)}><strong>{habit.title}</strong><span>{habit.description || (habit.frequency === 'daily' ? 'Codziennie' : `${habit.target_per_week} razy w tygodniu`)}</span></button><span className="habit-streak"><Flame size={15} />{streak}<small>dni</small></span><button className="icon-button" aria-label={`Archiwizuj ${habit.title}`} title="Archiwizuj nawyk" onClick={() => archive.mutate(habit.id)}><Archive size={16} /></button></div>
        <div className="habit-progress"><div className="progress-track"><span style={{ width: `${progress}%`, background: habit.color }} /></div><span>{weeklyCount}/{goal} w tym tygodniu</span></div>
        <div className="habit-log-row"><span className="habit-log-label">POSTĘP</span>{days.map((date) => {
          const dateString = format(date, 'yyyy-MM-dd')
          const log = habitLogs.find((item) => item.log_date === dateString)
          const future = isAfter(date, parseISO(day))
          return <button key={dateString} className={`habit-log ${log?.completed ? 'logged' : ''} ${future ? 'future' : ''}`} style={log?.completed ? { background: habit.color, borderColor: habit.color } : undefined} disabled={future || mark.isPending} aria-label={`${habit.title}: ${format(date, 'd MMMM', { locale: pl })}${log?.completed ? ', wykonano' : ', brak wpisu'}`} title={`${format(date, 'd MMM', { locale: pl })}${log?.completed ? ' · wykonano' : ''}`} onClick={() => mark.mutate({ habitId: habit.id, date: dateString, completed: Boolean(log?.completed) })}>{log?.completed ? <Check size={12} /> : null}</button>
        })}</div>
      </article>
    })}</div> : <div className="empty-card card"><div className="empty-icon"><Target size={22} /></div><h3>Każdy nawyk zaczyna się od decyzji</h3><p className="muted">Dodaj pierwszy nawyk i śledź swój postęp tydzień po tygodniu.</p><button className="button secondary" onClick={openCreate}><Plus size={16} />Dodaj nawyk</button></div>}
    {dialogOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="habit-dialog-title"><div className="modal-head"><div><span className="eyebrow">ŚWIADOMA REGULARNOŚĆ</span><h2 id="habit-dialog-title">{editing ? 'Edytuj nawyk' : 'Nowy nawyk'}</h2></div><button className="icon-button" aria-label="Zamknij" onClick={() => setDialogOpen(false)}><X size={18} /></button></div>
      <form className="modal-form" onSubmit={form.handleSubmit(submit)} noValidate><label>Nazwa<input autoFocus maxLength={100} placeholder="Np. Poranny spacer" {...form.register('title')} /></label>{form.formState.errors.title && <span className="field-error">{form.formState.errors.title.message}</span>}
        <label>Opis (opcjonalnie)<textarea rows={2} maxLength={300} placeholder="Dlaczego ten nawyk jest dla Ciebie ważny?" {...form.register('description')} /></label>
        <label>Częstotliwość<select {...form.register('frequency', { onChange: (event) => { if (event.target.value === 'daily') form.setValue('target_per_week', 7); else if (form.getValues('target_per_week') === 7) form.setValue('target_per_week', 3) } })}><option value="daily">Codziennie</option><option value="weekly">Cel tygodniowy</option></select></label>
        {frequency === 'weekly' && <label>Cel w tygodniu<select {...form.register('target_per_week', { valueAsNumber: true })}>{[1, 2, 3, 4, 5, 6, 7].map((number) => <option value={number} key={number}>{number} {number === 1 ? 'raz' : 'razy'} w tygodniu</option>)}</select></label>}
        <div className="field-label">Kolor oznaczenia<div className="color-options">{colors.map((color) => <button key={color} type="button" className="color-swatch" style={{ backgroundColor: color }} aria-label={`Wybierz kolor ${color}`} aria-pressed={selectedColor === color} onClick={() => form.setValue('color', color, { shouldDirty: true })} />)}</div></div>
        <div className="modal-actions"><span className="spacer" /><button type="button" className="button secondary" onClick={() => setDialogOpen(false)}>Anuluj</button><button className="button primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz nawyk'}</button></div>
      </form></div></div>}
  </section>
}
