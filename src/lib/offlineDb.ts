import Dexie, { type Table } from 'dexie'

export type PendingHabitLog = {
  id: string
  user_id: string
  habit_id: string
  log_date: string
  completed: boolean
  queued_at: string
}

class PrivateCalendarDatabase extends Dexie {
  pendingHabitLogs!: Table<PendingHabitLog, string>

  constructor() {
    super('private-calendar-offline')
    this.version(1).stores({
      pendingHabitLogs: '&id,user_id,[user_id+habit_id+log_date]',
    })
  }
}

const database = new PrivateCalendarDatabase()

export function savePendingHabitLog(log: Omit<PendingHabitLog, 'id' | 'queued_at'>) {
  return database.pendingHabitLogs.put({
    ...log,
    id: `${log.user_id}:${log.habit_id}:${log.log_date}`,
    queued_at: new Date().toISOString(),
  })
}

export function getPendingHabitLogs(userId: string) {
  return database.pendingHabitLogs.where('user_id').equals(userId).toArray()
}

export function removePendingHabitLog(log: Pick<PendingHabitLog, 'user_id' | 'habit_id' | 'log_date'>) {
  return database.pendingHabitLogs.delete(`${log.user_id}:${log.habit_id}:${log.log_date}`)
}

export function isNetworkFailure(error: { message?: string; name?: string }) {
  const message = `${error.name ?? ''} ${error.message ?? ''}`.toLocaleLowerCase()
  return error.name === 'TypeError' || message.includes('network') || message.includes('fetch') || message.includes('offline')
}
