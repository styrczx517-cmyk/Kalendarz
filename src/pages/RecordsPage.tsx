import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Circle, Clock3, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { getSupabase } from '../lib/supabase'
import type { CountdownRecord, JournalRecord, TaskRecord } from '../types/app'

type Props = { kind: 'tasks' | 'journal' | 'countdowns'; userId: string }
type Draft = { id?: string; title: string; detail: string; date: string; priority: 'low' | 'medium' | 'high' }

const config = {
  tasks: { title: 'Zadania', subtitle: 'Małe kroki składają się na wielkie rzeczy.', empty: 'Nie masz jeszcze zadań.', add: 'Nowe zadanie', kind: 'zadanie' },
  journal: { title: 'Dziennik', subtitle: 'Zatrzymaj chwilę. Zapisz to, co ważne.', empty: 'Twój dziennik czeka na pierwszy wpis.', add: 'Nowy wpis', kind: 'wpis' },
  countdowns: { title: 'Odliczanie', subtitle: 'Każdy ważny moment zasługuje na własne miejsce.', empty: 'Dodaj datę, na którą czekasz.', add: 'Nowy licznik', kind: 'licznik' },
}

function journalText(content: unknown): string {
  if (!content || typeof content !== 'object') return ''
  const json = content as { content?: Array<{ text?: string; content?: Array<{ text?: string }> }> }
  return json.content?.map((node) => node.text ?? node.content?.map((child) => child.text ?? '').join('') ?? '').join('\n') ?? ''
}

export function RecordsPage({ kind, userId }: Props) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all')
  const { data = [], isLoading, error } = useQuery({
    queryKey: [kind, userId],
    queryFn: async () => {
      const client = getSupabase()
      if (kind === 'tasks') {
        const { data: rows, error: queryError } = await client.from('tasks').select('*').order('created_at', { ascending: false })
        if (queryError) throw queryError
        return rows as TaskRecord[]
      }
      if (kind === 'journal') {
        const { data: rows, error: queryError } = await client.from('journal_entries').select('*').is('deleted_at', null).order('entry_date', { ascending: false })
        if (queryError) throw queryError
        return rows as JournalRecord[]
      }
      const { data: rows, error: queryError } = await client.from('countdowns').select('*').order('target_date')
      if (queryError) throw queryError
      return rows as CountdownRecord[]
    },
  })

  const save = useMutation({
    mutationFn: async (value: Draft) => {
      const client = getSupabase()
      if (kind === 'tasks') {
        const payload = { title: value.title.trim(), due_at: value.date ? new Date(value.date).toISOString() : null, priority: value.priority }
        const result = value.id ? await client.from('tasks').update(payload).eq('id', value.id) : await client.from('tasks').insert({ ...payload, user_id: userId })
        if (result.error) throw result.error
      } else if (kind === 'journal') {
        const payload = { title: value.title.trim(), entry_date: value.date || new Date().toISOString().slice(0, 10), content: { type: 'doc', content: value.detail ? [{ type: 'paragraph', content: [{ type: 'text', text: value.detail }] }] : [{ type: 'paragraph' }] } }
        const result = value.id ? await client.from('journal_entries').update(payload).eq('id', value.id) : await client.from('journal_entries').insert({ ...payload, user_id: userId })
        if (result.error) throw result.error
      } else {
        const payload = { title: value.title.trim(), target_date: value.date, description: value.detail.trim() || null }
        const result = value.id ? await client.from('countdowns').update(payload).eq('id', value.id) : await client.from('countdowns').insert({ ...payload, user_id: userId })
        if (result.error) throw result.error
      }
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: [kind, userId] }); setDraft(null) },
  })
  const toggleTask = useMutation({
    mutationFn: async (record: TaskRecord) => {
      const completed = record.status !== 'done'
      const { error: updateError } = await getSupabase().from('tasks').update({ status: completed ? 'done' : 'todo', progress: completed ? 100 : 0 }).eq('id', record.id)
      if (updateError) throw updateError
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['tasks', userId] }),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const client = getSupabase()
      const result = kind === 'tasks' ? await client.from('tasks').delete().eq('id', id)
        : kind === 'journal' ? await client.from('journal_entries').update({ deleted_at: new Date().toISOString() }).eq('id', id)
          : await client.from('countdowns').delete().eq('id', id)
      if (result.error) throw result.error
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [kind, userId] }),
  })
  const filtered = useMemo(() => data.filter((item) => {
    const text = kind === 'journal' ? `${(item as JournalRecord).title} ${journalText((item as JournalRecord).content)}` : (item as TaskRecord | CountdownRecord).title
    const matchesText = text.toLocaleLowerCase('pl').includes(search.toLocaleLowerCase('pl'))
    const matchesStatus = kind !== 'tasks' || filter === 'all' || ((item as TaskRecord).status === 'done' ? filter === 'done' : filter === 'open')
    return matchesText && matchesStatus
  }), [data, filter, kind, search])

  function openCreate() {
    setDraft({ title: '', detail: '', date: kind === 'journal' ? new Date().toISOString().slice(0, 10) : '', priority: 'medium' })
  }
  function editRecord(record: TaskRecord | JournalRecord | CountdownRecord) {
    if (kind === 'tasks') {
      const task = record as TaskRecord
      setDraft({ id: task.id, title: task.title, detail: '', date: task.due_at ? new Date(task.due_at).toISOString().slice(0, 16) : '', priority: task.priority })
    } else if (kind === 'journal') {
      const entry = record as JournalRecord
      setDraft({ id: entry.id, title: entry.title, detail: journalText(entry.content), date: entry.entry_date, priority: 'medium' })
    } else {
      const countdown = record as CountdownRecord
      setDraft({ id: countdown.id, title: countdown.title, detail: countdown.description ?? '', date: countdown.target_date, priority: 'medium' })
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft) save.mutate(draft)
  }
  function countdownDays(date: string) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const target = new Date(`${date}T00:00:00`)
    return Math.ceil((target.getTime() - today.getTime()) / 86400000)
  }

  return (
    <section className="page-section">
      <div className="page-heading">
        <div><span className="eyebrow">TWOJE PRYWATNE MIEJSCE</span><h1>{config[kind].title}</h1><p className="muted">{config[kind].subtitle}</p></div>
        <button className="button primary" onClick={openCreate}><Plus size={17} />{config[kind].add}</button>
      </div>
      <div className="collection-controls card">
        <div className="search-field"><Search size={16} /><input placeholder={`Szukaj: ${config[kind].title.toLocaleLowerCase('pl')}…`} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        {kind === 'tasks' && <div className="filter-tabs" role="group" aria-label="Filtruj zadania">{(['all', 'open', 'done'] as const).map((value) => <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{value === 'all' ? 'Wszystkie' : value === 'open' ? 'Do zrobienia' : 'Ukończone'}</button>)}</div>}
      </div>
      {(error || save.error || remove.error || toggleTask.error) && <div className="notice error" role="alert">{(error || save.error || remove.error || toggleTask.error)?.message}</div>}
      {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie…</div> : filtered.length ? <div className={`record-grid ${kind === 'journal' ? 'journal-grid' : ''}`}>
        {filtered.map((record) => {
          if (kind === 'tasks') {
            const task = record as TaskRecord
            return <article className={`record-card card task-card ${task.status === 'done' ? 'is-complete' : ''}`} key={task.id}>
              <button className="task-check" aria-label={task.status === 'done' ? 'Oznacz jako niewykonane' : 'Oznacz jako wykonane'} onClick={() => toggleTask.mutate(task)}>{task.status === 'done' ? <Check size={17} /> : <Circle size={17} />}</button>
              <button className="record-content" onClick={() => editRecord(task)}><strong>{task.title}</strong><span className="record-meta"><span className={`priority-dot ${task.priority}`} />{task.due_at ? new Date(task.due_at).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : 'Bez terminu'}</span></button>
              <button className="icon-button record-remove" aria-label="Usuń zadanie" onClick={() => remove.mutate(task.id)}><Trash2 size={15} /></button>
            </article>
          }
          if (kind === 'journal') {
            const entry = record as JournalRecord
            return <article className="journal-card card" key={entry.id}><button className="record-content journal-open" onClick={() => editRecord(entry)}><span className="eyebrow">{new Date(`${entry.entry_date}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}</span><strong>{entry.title || 'Bez tytułu'}</strong><p>{journalText(entry.content) || 'Pusty wpis'}</p></button><button className="icon-button record-remove" aria-label="Przenieś do kosza" onClick={() => remove.mutate(entry.id)}><Trash2 size={15} /></button></article>
          }
          const countdown = record as CountdownRecord
          const days = countdownDays(countdown.target_date)
          return <article className="countdown-card card" key={countdown.id}><div className="countdown-icon" style={{ color: countdown.color }}><Clock3 size={20} /></div><button className="record-content" onClick={() => editRecord(countdown)}><strong>{countdown.title}</strong><span className="countdown-number">{days < 0 ? Math.abs(days) : days}<small>{days < 0 ? 'dni temu' : 'dni'}</small></span><span className="record-meta">{new Date(`${countdown.target_date}T12:00:00`).toLocaleDateString('pl-PL')}</span></button><button className="icon-button record-remove" aria-label="Usuń licznik" onClick={() => remove.mutate(countdown.id)}><Trash2 size={15} /></button></article>
        })}
      </div> : <div className="empty-card card"><div className="empty-icon"><Circle size={22} /></div><h3>{config[kind].empty}</h3><p className="muted">Dodaj pierwszy {config[kind].kind} i zacznij budować swój rytm.</p><button className="button secondary" onClick={openCreate}><Plus size={16} />{config[kind].add}</button></div>}
      {draft && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setDraft(null) }}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="record-title"><div className="modal-head"><div><span className="eyebrow">ZAPISZ DLA SIEBIE</span><h2 id="record-title">{draft.id ? 'Edytuj' : 'Dodaj'} {config[kind].kind}</h2></div><button className="icon-button" aria-label="Zamknij" onClick={() => setDraft(null)}>×</button></div>
        <form className="modal-form" onSubmit={submit}><label>{kind === 'journal' ? 'Tytuł wpisu' : 'Nazwa'}<input autoFocus required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
          {kind === 'tasks' && <><label>Termin<input type="datetime-local" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label><label>Priorytet<select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as Draft['priority'] })}><option value="low">Niski</option><option value="medium">Średni</option><option value="high">Wysoki</option></select></label></>}
          {kind === 'journal' && <><label>Data<input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label><label>Co dziś chodzi Ci po głowie?<textarea rows={7} value={draft.detail} onChange={(e) => setDraft({ ...draft, detail: e.target.value })} placeholder="Zapisz swoje myśli…" /></label></>}
          {kind === 'countdowns' && <><label>Ważna data<input type="date" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label><label>Opis<textarea rows={3} value={draft.detail} onChange={(e) => setDraft({ ...draft, detail: e.target.value })} /></label></>}
          {save.error && <div className="notice error" role="alert">{save.error.message}</div>}<div className="modal-actions">{draft.id && <button type="button" className="button danger-ghost" onClick={() => { remove.mutate(draft.id!); setDraft(null) }}>Usuń</button>}<span className="spacer" /><button type="button" className="button secondary" onClick={() => setDraft(null)}>Anuluj</button><button className="button primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz'}</button></div>
        </form></div></div>}
    </section>
  )
}
