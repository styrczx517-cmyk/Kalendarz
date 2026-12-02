import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { pl } from 'date-fns/locale'
import { CalendarRange, CheckCircle2, FolderKanban, Plus, Target, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getSupabase } from '../../lib/supabase'

type Props = { userId: string }
type ProjectStatus = 'planning' | 'active' | 'paused' | 'completed' | 'cancelled'
type Project = {
  id: string
  name: string
  description: string | null
  status: ProjectStatus
  priority: 'low' | 'medium' | 'high'
  starts_at: string | null
  ends_at: string | null
  progress: number
}
type Milestone = {
  id: string
  project_id: string
  name: string
  description: string | null
  due_at: string | null
  completed: boolean
}

const projectSchema = z.object({
  name: z.string().trim().min(1, 'Wpisz nazwę projektu.').max(140),
  description: z.string().trim().max(1000),
  status: z.enum(['planning', 'active', 'paused', 'completed', 'cancelled']),
  priority: z.enum(['low', 'medium', 'high']),
  starts_at: z.string(),
  ends_at: z.string(),
})
type ProjectForm = z.infer<typeof projectSchema>

const statusLabels: Record<ProjectStatus, string> = {
  planning: 'Planowanie',
  active: 'Aktywny',
  paused: 'Wstrzymany',
  completed: 'Ukończony',
  cancelled: 'Anulowany',
}

export function ProjectsPage({ userId }: Props) {
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [milestoneName, setMilestoneName] = useState('')
  const [milestoneDue, setMilestoneDue] = useState('')
  const form = useForm<ProjectForm>({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: '', description: '', status: 'planning', priority: 'medium', starts_at: '', ends_at: '' },
  })
  const { data, isLoading, error } = useQuery({
    queryKey: ['projects', userId],
    queryFn: async () => {
      const [projectsResult, milestonesResult] = await Promise.all([
        getSupabase().from('projects').select('*').order('updated_at', { ascending: false }),
        getSupabase().from('project_milestones').select('*').order('due_at', { ascending: true, nullsFirst: false }),
      ])
      if (projectsResult.error) throw projectsResult.error
      if (milestonesResult.error) throw milestonesResult.error
      return { projects: projectsResult.data as Project[], milestones: milestonesResult.data as Milestone[] }
    },
  })
  const save = useMutation({
    mutationFn: async (values: ProjectForm) => {
      const progress = values.status === 'completed' ? 100 : 0
      const payload = {
        name: values.name,
        description: values.description || null,
        status: values.status,
        priority: values.priority,
        starts_at: values.starts_at ? new Date(`${values.starts_at}T12:00:00`).toISOString() : null,
        ends_at: values.ends_at ? new Date(`${values.ends_at}T12:00:00`).toISOString() : null,
        progress,
        updated_at: new Date().toISOString(),
      }
      const { error: saveError } = await getSupabase().from('projects').insert({ ...payload, user_id: userId })
      if (saveError) throw saveError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', userId] })
      toast.success('Projekt został utworzony.')
      setDialogOpen(false)
      form.reset()
    },
    onError: (reason) => toast.error(reason instanceof Error ? reason.message : 'Nie udało się utworzyć projektu.'),
  })
  const updateStatus = useMutation({
    mutationFn: async ({ projectId, status }: { projectId: string; status: ProjectStatus }) => {
      const { error: updateError } = await getSupabase().from('projects').update({
        status,
        progress: status === 'completed' ? 100 : undefined,
        updated_at: new Date().toISOString(),
      }).eq('id', projectId)
      if (updateError) throw updateError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', userId] })
      toast.success('Zaktualizowano status projektu.')
    },
  })
  const removeProject = useMutation({
    mutationFn: async (projectId: string) => {
      const { error: deleteError } = await getSupabase().from('projects').delete().eq('id', projectId)
      if (deleteError) throw deleteError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', userId] })
      setSelectedId(null)
      toast.success('Projekt został usunięty.')
    },
  })
  const addMilestone = useMutation({
    mutationFn: async () => {
      if (!selectedId || !milestoneName.trim()) throw new Error('Wpisz nazwę kamienia milowego.')
      const { error: saveError } = await getSupabase().from('project_milestones').insert({
        project_id: selectedId,
        user_id: userId,
        name: milestoneName.trim(),
        due_at: milestoneDue ? new Date(`${milestoneDue}T12:00:00`).toISOString() : null,
      })
      if (saveError) throw saveError
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', userId] })
      setMilestoneName('')
      setMilestoneDue('')
      toast.success('Dodano kamień milowy.')
    },
  })
  const toggleMilestone = useMutation({
    mutationFn: async (milestone: Milestone) => {
      const { error: updateError } = await getSupabase().from('project_milestones').update({ completed: !milestone.completed }).eq('id', milestone.id)
      if (updateError) throw updateError
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['projects', userId] }),
  })
  const removeMilestone = useMutation({
    mutationFn: async (milestoneId: string) => {
      const { error: deleteError } = await getSupabase().from('project_milestones').delete().eq('id', milestoneId)
      if (deleteError) throw deleteError
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['projects', userId] }),
  })

  const selected = data?.projects.find((project) => project.id === selectedId) ?? null
  const selectedMilestones = data?.milestones.filter((milestone) => milestone.project_id === selectedId) ?? []
  const statuses: ProjectStatus[] = ['planning', 'active', 'paused', 'completed']

  return <section className="page-section">
    <div className="page-heading"><div><span className="eyebrow">WIZJA, PLAN I REALIZACJA</span><h1>Projekty</h1><p className="muted">Organizuj cel, terminy i kamienie milowe w jednym miejscu.</p></div><button className="button primary" onClick={() => { form.reset(); setDialogOpen(true) }}><Plus size={17} />Nowy projekt</button></div>
    {error && <div className="notice error" role="alert">{error.message}</div>}
    {isLoading ? <div className="loading-state"><span className="spinner" />Ładowanie projektów…</div> : data?.projects.length ? <div className="project-kanban">
      {statuses.map((status) => {
        const projects = data.projects.filter((project) => project.status === status)
        return <section className="project-column" key={status}><div className="project-column-head"><span>{statusLabels[status]}</span><b>{projects.length}</b></div><div className="project-column-list">
          {projects.map((project) => <article className={`project-card card ${selectedId === project.id ? 'selected' : ''}`} key={project.id}><button className="project-open" onClick={() => setSelectedId(project.id)}><span className={`project-priority ${project.priority}`} /><strong>{project.name}</strong>{project.description && <p>{project.description}</p>}<div className="project-progress"><span><i style={{ width: `${project.progress}%` }} /></span><small>{project.progress}%</small></div>{project.ends_at && <span className="project-due"><CalendarRange size={12} />{format(new Date(project.ends_at), 'd MMM yyyy', { locale: pl })}</span>}</button></article>)}
          {!projects.length && <div className="project-empty">Brak projektów</div>}
        </div></section>
      })}
    </div> : <div className="empty-card card"><div className="empty-icon"><FolderKanban size={22} /></div><h3>Zacznij od jednego projektu</h3><p className="muted">Dodaj cel, zdefiniuj termin i podziel go na kamienie milowe.</p><button className="button secondary" onClick={() => setDialogOpen(true)}><Plus size={16} />Nowy projekt</button></div>}
    {selected && <aside className="project-detail card"><div className="project-detail-head"><div><span className="eyebrow">SZCZEGÓŁY PROJEKTU</span><h2>{selected.name}</h2></div><button className="icon-button" aria-label="Zamknij szczegóły" onClick={() => setSelectedId(null)}><X size={17} /></button></div><p className="muted project-description">{selected.description || 'Brak opisu projektu.'}</p>
      <label className="project-status-field">Status<select value={selected.status} onChange={(event) => updateStatus.mutate({ projectId: selected.id, status: event.target.value as ProjectStatus })}>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <div className="project-milestones"><div className="project-detail-section-title"><span><Target size={15} />Kamienie milowe</span><b>{selectedMilestones.filter((milestone) => milestone.completed).length}/{selectedMilestones.length}</b></div>
        {selectedMilestones.map((milestone) => <div className={`milestone-row ${milestone.completed ? 'completed' : ''}`} key={milestone.id}><button className="milestone-check" aria-label={milestone.completed ? 'Otwórz ponownie kamień milowy' : 'Ukończ kamień milowy'} onClick={() => toggleMilestone.mutate(milestone)}>{milestone.completed ? <CheckCircle2 size={16} /> : <span />}</button><span><strong>{milestone.name}</strong>{milestone.due_at && <small>{format(new Date(milestone.due_at), 'd MMM yyyy', { locale: pl })}</small>}</span><button className="icon-button" aria-label="Usuń kamień milowy" onClick={() => removeMilestone.mutate(milestone.id)}><Trash2 size={14} /></button></div>)}
        <div className="milestone-form"><input value={milestoneName} onChange={(event) => setMilestoneName(event.target.value)} placeholder="Nazwa kamienia milowego…" aria-label="Nazwa kamienia milowego" /><input type="date" value={milestoneDue} onChange={(event) => setMilestoneDue(event.target.value)} aria-label="Termin kamienia milowego" /><button className="icon-button" aria-label="Dodaj kamień milowy" onClick={() => addMilestone.mutate()}><Plus size={16} /></button></div>
      </div>
      <button className="button danger-ghost project-delete" onClick={() => removeProject.mutate(selected.id)} disabled={removeProject.isPending}><Trash2 size={15} />Usuń projekt</button>
    </aside>}
    {dialogOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="project-dialog-title"><div className="modal-head"><div><span className="eyebrow">NOWY CEL</span><h2 id="project-dialog-title">Utwórz projekt</h2></div><button className="icon-button" aria-label="Zamknij" onClick={() => setDialogOpen(false)}><X size={18} /></button></div>
      <form className="modal-form" onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate><label>Nazwa projektu<input autoFocus {...form.register('name')} maxLength={140} placeholder="Np. Przenosiny i porządkowanie" /></label>{form.formState.errors.name && <span className="field-error">{form.formState.errors.name.message}</span>}<label>Opis<textarea rows={4} {...form.register('description')} maxLength={1000} placeholder="Co chcesz osiągnąć?" /></label><div className="form-grid"><label>Status<select {...form.register('status')}>{Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Priorytet<select {...form.register('priority')}><option value="low">Niski</option><option value="medium">Średni</option><option value="high">Wysoki</option></select></label></div><div className="form-grid"><label>Start<input type="date" {...form.register('starts_at')} /></label><label>Termin<input type="date" {...form.register('ends_at')} /></label></div><div className="modal-actions"><span className="spacer" /><button type="button" className="button secondary" onClick={() => setDialogOpen(false)}>Anuluj</button><button className="button primary" disabled={save.isPending}>{save.isPending ? 'Tworzenie…' : 'Utwórz projekt'}</button></div></form>
    </div></div>}
  </section>
}
