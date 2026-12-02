import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import multiMonthPlugin from '@fullcalendar/multimonth'
import plLocale from '@fullcalendar/core/locales/pl'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronDown, Plus, Search, X } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import type { DateSelectArg, EventApi, EventClickArg, EventInput } from '@fullcalendar/core'
import { getSupabase } from '../lib/supabase'
import type { CalendarEvent } from '../types/app'

type Props = { userId: string }
type EventDraft = { id?: string; title: string; starts_at: string; ends_at: string; all_day: boolean; color: string; location: string; description: string; priority: 'low' | 'medium' | 'high' }
const colors = ['#7667e8', '#36a58b', '#ef9e4b', '#e86d89', '#4689d8']

function localInput(date: Date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return shifted.toISOString().slice(0, 16)
}

export function CalendarPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [search, setSearch] = useState('')
  const { data: calendars = [], isLoading: calendarsLoading } = useQuery({
    queryKey: ['calendars', userId],
    queryFn: async () => {
      const { data, error } = await getSupabase().from('calendars').select('id,name,color').order('created_at')
      if (error) throw error
      return data
    },
  })
  const calendar = calendars[0]
  const { data: records = [], isLoading, error } = useQuery({
    queryKey: ['events', userId],
    queryFn: async () => {
      const { data, error: queryError } = await getSupabase().from('events').select('*').order('starts_at')
      if (queryError) throw queryError
      return data as CalendarEvent[]
    },
  })
  const save = useMutation({
    mutationFn: async (value: EventDraft) => {
      if (!calendar) throw new Error('Nie znaleziono kalendarza. Odśwież stronę lub skontaktuj się z administratorem.')
      const payload = {
        title: value.title.trim(),
        starts_at: new Date(value.starts_at).toISOString(),
        ends_at: new Date(value.ends_at).toISOString(),
        all_day: value.all_day,
        color: value.color,
        location: value.location.trim() || null,
        description: value.description.trim() || null,
        priority: value.priority,
      }
      const client = getSupabase()
      const result = value.id
        ? await client.from('events').update(payload).eq('id', value.id)
        : await client.from('events').insert({ ...payload, user_id: userId, calendar_id: calendar.id })
      if (result.error) throw result.error
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events', userId] })
      setDraft(null)
    },
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: deleteError } = await getSupabase().from('events').delete().eq('id', id)
      if (deleteError) throw deleteError
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events', userId] })
      setDraft(null)
    },
  })
  const move = useMutation({
    mutationFn: async ({ id, start, end }: { id: string; start: Date; end: Date | null }) => {
      const { error: updateError } = await getSupabase().from('events').update({
        starts_at: start.toISOString(),
        ...(end ? { ends_at: end.toISOString() } : {}),
      }).eq('id', id)
      if (updateError) throw updateError
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['events', userId] }),
  })
  const filtered = useMemo(() => records.filter((event) => event.title.toLocaleLowerCase('pl').includes(search.toLocaleLowerCase('pl'))), [records, search])
  const events: EventInput[] = filtered.map((event) => ({
    id: event.id,
    title: event.title,
    start: event.starts_at,
    end: event.ends_at,
    allDay: event.all_day,
    backgroundColor: event.color,
    borderColor: event.color,
    extendedProps: { record: event },
  }))

  function newEvent(start = new Date(), end?: Date, allDay = false) {
    const startDate = new Date(start)
    const endDate = end ? new Date(end) : new Date(startDate.getTime() + 60 * 60 * 1000)
    if (allDay) endDate.setDate(endDate.getDate() + (end ? 0 : 1))
    setDraft({ title: '', starts_at: localInput(startDate), ends_at: localInput(endDate), all_day: allDay, color: colors[0], location: '', description: '', priority: 'medium' })
  }
  function editEvent(event: EventClickArg['event']) {
    const record = event.extendedProps.record as CalendarEvent
    setDraft({
      id: record.id,
      title: record.title,
      starts_at: localInput(new Date(record.starts_at)),
      ends_at: localInput(new Date(record.ends_at)),
      all_day: record.all_day,
      color: record.color,
      location: record.location ?? '',
      description: record.description ?? '',
      priority: record.priority,
    })
  }
  function onDateSelect(info: DateSelectArg) {
    newEvent(info.start, info.end, info.allDay)
  }
  function onMove(info: { event: EventApi }) {
    if (!info.event.start) return
    move.mutate({ id: info.event.id, start: info.event.start, end: info.event.end })
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft) save.mutate(draft)
  }

  if (calendarsLoading || isLoading) return <div className="loading-state"><span className="spinner" />Ładowanie kalendarza…</div>
  if (error) return <div className="notice error">{error.message}</div>
  if (!calendar) return <div className="notice error">Nie znaleziono kalendarza. Sprawdź migracje Supabase i zaloguj się ponownie.</div>

  return (
    <section className="page-section">
      <div className="page-heading calendar-heading">
        <div><span className="eyebrow">TWÓJ CZAS, NA TWOICH ZASADACH</span><h1>Kalendarz</h1><p className="muted">Zaplanuj dzień, zostawiając miejsce na to, co ważne.</p></div>
        <button className="button primary" onClick={() => newEvent()}><Plus size={17} /> Nowe wydarzenie</button>
      </div>
      <div className="calendar-toolbar card">
        <div className="calendar-select"><span className="calendar-dot" style={{ backgroundColor: calendar.color }} /><span>{calendar.name}</span><ChevronDown size={15} /></div>
        <div className="search-field"><Search size={16} /><input aria-label="Szukaj wydarzeń" placeholder="Szukaj wydarzeń…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>
      {(save.error || remove.error || move.error) && <div className="notice error" role="alert">{(save.error || remove.error || move.error)?.message}</div>}
      <div className="calendar-card card">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin, multiMonthPlugin]}
          locale={plLocale}
          timeZone="Europe/Warsaw"
          firstDay={1}
          initialView="dayGridMonth"
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek,multiMonthYear' }}
          buttonText={{ today: 'Dziś', month: 'Miesiąc', week: 'Tydzień', day: 'Dzień', list: 'Agenda', year: 'Rok' }}
          views={{ multiMonthYear: { buttonText: 'Rok' } }}
          events={events}
          selectable
          editable
          dayMaxEvents
          height="auto"
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          select={onDateSelect}
          dateClick={(info) => { if (info.view.type !== 'multiMonthYear') newEvent(info.date, undefined, info.allDay) }}
          eventClick={(info) => editEvent(info.event)}
          eventDrop={onMove}
          eventResize={onMove}
          selectMirror
        />
      </div>
      {draft && <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setDraft(null) }}>
        <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="event-modal-title">
          <div className="modal-head"><div><span className="eyebrow">PLANOWANIE</span><h2 id="event-modal-title">{draft.id ? 'Edytuj wydarzenie' : 'Nowe wydarzenie'}</h2></div><button className="icon-button" aria-label="Zamknij" onClick={() => setDraft(null)}><X size={18} /></button></div>
          <form onSubmit={submit} className="modal-form">
            <label>Tytuł<input autoFocus required maxLength={200} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Np. Spotkanie projektowe" /></label>
            <div className="form-grid"><label>Od<input type="datetime-local" required value={draft.starts_at} onChange={(e) => setDraft({ ...draft, starts_at: e.target.value })} /></label><label>Do<input type="datetime-local" required value={draft.ends_at} onChange={(e) => setDraft({ ...draft, ends_at: e.target.value })} /></label></div>
            <label className="check-label"><input type="checkbox" checked={draft.all_day} onChange={(e) => setDraft({ ...draft, all_day: e.target.checked })} /> Cały dzień</label>
            <label>Lokalizacja<input value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder="Dodaj miejsce" /></label>
            <label>Opis<textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Szczegóły wydarzenia…" /></label>
            <div className="form-grid"><label>Priorytet<select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as EventDraft['priority'] })}><option value="low">Niski</option><option value="medium">Średni</option><option value="high">Wysoki</option></select></label><div className="field-label">Kolor<div className="color-options">{colors.map((color) => <button key={color} type="button" aria-label={`Kolor ${color}`} aria-pressed={draft.color === color} className="color-swatch" style={{ backgroundColor: color }} onClick={() => setDraft({ ...draft, color })} />)}</div></div></div>
            {save.error && <div className="notice error" role="alert">{save.error.message}</div>}
            <div className="modal-actions">{draft.id && <button type="button" className="button danger-ghost" disabled={remove.isPending} onClick={() => remove.mutate(draft.id!)}>Usuń</button>}<span className="spacer" /><button type="button" className="button secondary" onClick={() => setDraft(null)}>Anuluj</button><button className="button primary" disabled={save.isPending}>{save.isPending ? 'Zapisywanie…' : 'Zapisz wydarzenie'}</button></div>
          </form>
        </div>
      </div>}
      {!records.length && <div className="calendar-empty"><CalendarDays size={18} /><span>Twój kalendarz jest gotowy. Dodaj pierwsze wydarzenie.</span></div>}
    </section>
  )
}
