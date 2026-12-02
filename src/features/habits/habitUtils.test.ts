import { describe, expect, it } from 'vitest'
import { getHabitStreak, mergeHabitLogs } from './habitUtils'

const log = (id: string, date: string, completed = true) => ({
  id,
  habit_id: 'habit-1',
  log_date: date,
  completed,
})

describe('getHabitStreak', () => {
  it('counts consecutive days including today', () => {
    expect(getHabitStreak([
      log('1', '2026-11-30'),
      log('2', '2026-11-29'),
      log('3', '2026-11-28'),
      log('4', '2026-11-26'),
    ], 'habit-1', '2026-11-30')).toBe(3)
  })

  it('keeps yesterday streak when today is not logged yet', () => {
    expect(getHabitStreak([log('1', '2026-11-29'), log('2', '2026-11-28')], 'habit-1', '2026-11-30')).toBe(2)
  })

  it('resets after a missed day and ignores incomplete logs', () => {
    expect(getHabitStreak([
      log('1', '2026-11-30'),
      log('2', '2026-11-29', false),
      log('3', '2026-11-28'),
    ], 'habit-1', '2026-11-30')).toBe(1)
  })
})

describe('mergeHabitLogs', () => {
  it('uses the queued value for matching user habit-days without duplicating it', () => {
    const persisted = [log('server', '2026-11-30'), log('older', '2026-11-29')]
    const pending = [log('offline', '2026-11-30', false)]
    const merged = mergeHabitLogs(persisted, pending)
    expect(merged).toHaveLength(2)
    expect(merged.find((item) => item.log_date === '2026-11-30')?.completed).toBe(false)
  })
})
