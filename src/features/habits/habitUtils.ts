import { format, parseISO, subDays } from 'date-fns'

export type HabitLogLike = { id: string; habit_id: string; log_date: string; completed: boolean }

export function getHabitStreak(logs: HabitLogLike[], habitId: string, today: string) {
  const completed = new Set(logs.filter((log) => log.habit_id === habitId && log.completed).map((log) => log.log_date))
  let cursor = parseISO(today)
  if (!completed.has(today)) cursor = subDays(cursor, 1)
  let streak = 0
  while (completed.has(format(cursor, 'yyyy-MM-dd'))) {
    streak += 1
    cursor = subDays(cursor, 1)
  }
  return streak
}

export function mergeHabitLogs<T extends HabitLogLike>(persisted: T[], pending: T[]) {
  const byDay = new Map<string, T>()
  for (const log of persisted) byDay.set(`${log.habit_id}:${log.log_date}`, log)
  for (const log of pending) byDay.set(`${log.habit_id}:${log.log_date}`, log)
  return Array.from(byDay.values())
}
