import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, subDays } from 'date-fns'
import { pl } from 'date-fns/locale'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useForm, useWatch } from 'react-hook-form'
import { CalendarDays, Heart, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { getSupabase } from '../../lib/supabase'
import { getWarsawDate } from '../../utils/dates'

type Props = { userId: string }
type Mood = 'great' | 'good' | 'okay' | 'low' | 'rough'
type MoodEntry = { id: string; entry_date: string; mood: Mood; reflection: string }

const moods: { value: Mood; emoji: string; label: string; color: string }[] = [
  { value: 'great', emoji: '😊', label: 'Świetnie', color: '#42a982' },
  { value: 'good', emoji: '🙂', label: 'Dobrze', color: '#81ae71' },
  { value: 'okay', emoji: '😐', label: 'W porządku', color: '#d3a44c' },
  { value: 'low', emoji: '😔', label: 'Słabo', color: '#d78667' },
  { value: 'rough', emoji: '🌧️', label: 'Ciężko', color: '#9b7ac8' },
]

const moodSchema = z.object({
  entry_date: z.string().date('Wybierz prawidłową datę.'),
  mood: z.enum(['great', 'good', 'okay', 'low', 'rough']).optional(),
  reflection: z.string().max(2000, 'Refleksja może mieć maksymalnie 2000 znaków.'),
}).superRefine((value, context) => {
  if (!value.mood) context.addIssue({ code: 'custom', message: 'Wybierz nastrój.', path: ['mood'] })
})
type MoodForm = z.infer<typeof moodSchema>
const today = () => getWarsawDate()

export function MoodPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const form = useForm<MoodForm>({
    resolver: zodResolver(moodSchema),
    defaultValues: { entry_date: today(), mood: undefined, reflection: '' },
  })
  const selectedMood = useWatch({ control: form.control, name: 'mood' })
  const reflection = useWatch({ control: form.control, name: 'reflection', defaultValue: '' })
  const { data: entries = [], isLoading, error } = useQuery({
    queryKey: ['mood-entries', userId],
    queryFn: async () => {
      const since = format(subDays(new Date(`${today()}T12:00:00`), 89), 'yyyy-MM-dd')
      const { data, error: queryError } = await getSupabase().from('mood_entries').select('*').gte('entry_date', since).order('entry_date', { ascending: false })
      if (queryError) throw queryError
      return data as MoodEntry[]
    },
  })
  const save = useMutation({
    mutationFn: async (values: MoodForm) => {
      if (!values.mood) throw new Error('Wybierz nastrój przed zapisem.')
      const { error: saveError } = await getSupabase().from('mood_entries').upsert({
        user_id: userId,
        entry_date: values.entry_date,
        mood: values.mood,
        reflection: values.reflection.trim(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,entry_date' })
      if (saveError) throw saveError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mood-entries', userId] })
      toast.success('Zapisano Twoją refleksję.')
      form.reset({ entry_date: today(), mood: undefined, reflection: '' })
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się zapisać wpisu.'),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: deleteError } = await getSupabase().from('mood_entries').delete().eq('id', id)
      if (deleteError) throw deleteError
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['mood-entries', userId] })
      toast.success('Usunięto wpis nastroju.')
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się usunąć wpisu.'),
  })
  const chartData = moods.map((mood) => ({
    name: mood.label,
    wpisy: entries.filter((entry) => entry.mood === mood.value).length,
    fill: mood.color,
  })).filter((item) => item.wpisy > 0)

  function selectEntry(entry: MoodEntry) {
    form.reset({ entry_date: entry.entry_date, mood: entry.mood, reflection: entry.reflection })
  }

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">ZATRZYMAJ SIĘ NA CHWILĘ</span><h1>Nastrój</h1><p className="muted">Prywatna przestrzeń na codzienny check-in i refleksję.</p></div></div>
    <div className="mood-layout">
      <article className="mood-entry-card card"><div className="mood-card-heading"><span className="mood-heart"><Heart size={18} /></span><div><span className="eyebrow">CODZIENNY CHECK-IN</span><h2>Jak się dziś czujesz?</h2></div></div><p className="muted mood-guidance">Wybierz odpowiedź, która najlepiej pasuje do tej chwili. Każdy nastrój jest w porządku.</p>
        <form className="mood-form" onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate><label>Data<input type="date" max={today()} {...form.register('entry_date', { onChange: (event) => { const selected = entries.find((entry) => entry.entry_date === event.target.value); if (selected) selectEntry(selected); else { form.setValue('mood', undefined); form.setValue('reflection', ''); } } })} /></label><div className="mood-choices" role="radiogroup" aria-label="Wybierz nastrój">{moods.map((mood) => <button key={mood.value} type="button" role="radio" aria-checked={selectedMood === mood.value} className={`mood-choice ${selectedMood === mood.value ? 'selected' : ''}`} onClick={() => form.setValue('mood', mood.value, { shouldValidate: true, shouldDirty: true })}><span>{mood.emoji}</span><small>{mood.label}</small></button>)}</div>{form.formState.errors.mood && <span className="field-error">{form.formState.errors.mood.message}</span>}<label>Krótka refleksja <span className="optional">(opcjonalnie)</span><textarea rows={4} maxLength={2000} placeholder="Czy coś wpłynęło dziś na Twój nastrój?" {...form.register('reflection')} /></label><div className="mood-form-bottom"><span>{reflection.length}/2000</span><button className="button primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz check-in'}</button></div></form>
      </article>
      <article className="mood-chart-card card"><div><span className="eyebrow">OSTATNIE 90 DNI</span><h2>Twoje wpisy</h2><p className="muted">Rozkład zapisanych check-inów, bez ocen i diagnoz.</p></div>{isLoading ? <div className="loading-state"><span className="spinner" /></div> : chartData.length ? <div className="mood-chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} layout="vertical" margin={{ top: 8, right: 12, bottom: 0, left: 2 }}><CartesianGrid strokeDasharray="3 5" horizontal={false} stroke="var(--line)" /><XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} /><YAxis type="category" dataKey="name" width={83} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} /><Tooltip cursor={{ fill: 'var(--surface-soft)' }} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--ink)' }} /><Bar dataKey="wpisy" name="Wpisy" radius={[0, 5, 5, 0]}>{chartData.map((item) => <Cell key={item.name} fill={item.fill} />)}</Bar></BarChart></ResponsiveContainer></div> : <div className="mood-chart-empty"><CalendarDays size={21} /><span>Wpisy pojawią się tutaj, gdy zaczniesz robić check-in.</span></div>}<div className="mood-privacy">🔒 Wpisy są prywatne. Statystyki nie stanowią diagnozy medycznej.</div></article>
    </div>
    <div className="mood-history-head"><div><span className="eyebrow">TWOJA HISTORIA</span><h2>Ostatnie wpisy</h2></div><span className="muted">{entries.length} {entries.length === 1 ? 'wpis' : 'wpisów'}</span></div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie historii…</div> : entries.length ? <div className="mood-history">{entries.map((entry) => {
      const mood = moods.find((item) => item.value === entry.mood)!
      return <article className="mood-history-item card" key={entry.id}><span className="mood-history-emoji">{mood.emoji}</span><button className="mood-history-content" onClick={() => selectEntry(entry)}><span className="eyebrow">{format(new Date(`${entry.entry_date}T12:00:00`), 'EEEE, d MMMM yyyy', { locale: pl })}</span><strong>{mood.label}</strong>{entry.reflection && <p>{entry.reflection}</p>}</button><button className="icon-button" aria-label="Usuń wpis" title="Usuń wpis" onClick={() => remove.mutate(entry.id)}><Trash2 size={16} /></button></article>
    })}</div> : <div className="empty-card card"><div className="empty-icon"><Heart size={22} /></div><h3>Twoja historia zaczyna się tutaj</h3><p className="muted">Wpisy pozostają prywatne i możesz je usunąć w dowolnym momencie.</p></div>}
  </section>
}
