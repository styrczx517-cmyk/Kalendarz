export type Section = 'overview' | 'calendar' | 'tasks' | 'notes' | 'journal' | 'countdowns' | 'habits' | 'mood' | 'projects' | 'time-manager' | 'admin'

export type AppRole = 'owner' | 'admin' | 'moderator' | 'user' | 'guest'
export const appRoles: AppRole[] = ['owner', 'admin', 'moderator', 'user', 'guest']

export const appRoleLabels: Record<AppRole, string> = {
  owner: 'Właściciel',
  admin: 'Administrator',
  moderator: 'Moderator',
  user: 'Użytkownik',
  guest: 'Gość',
}

export function isAppRole(value: string): value is AppRole {
  return appRoles.includes(value as AppRole)
}

export type CalendarEvent = {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string
  all_day: boolean
  color: string
  location: string | null
  priority: 'low' | 'medium' | 'high'
  user_id: string
  calendar_id: string
}

export type TaskRecord = {
  id: string
  title: string
  due_at: string | null
  status: 'todo' | 'in_progress' | 'done'
  priority: 'low' | 'medium' | 'high'
  user_id: string
  created_at: string
}

export type NoteRecord = {
  id: string
  title: string
  content: unknown
  favorite: boolean
  pinned: boolean
  user_id: string
  updated_at: string
}

export type JournalRecord = {
  id: string
  title: string
  content: unknown
  mood: string | null
  entry_date: string
  user_id: string
}

export type CountdownRecord = {
  id: string
  title: string
  target_date: string
  description: string | null
  color: string
  user_id: string
}
