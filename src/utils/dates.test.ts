import { describe, expect, it } from 'vitest'
import { getWarsawDate } from './dates'

describe('getWarsawDate', () => {
  it('uses the Warsaw calendar day even when the browser is on UTC', () => {
    expect(getWarsawDate(new Date('2026-01-01T23:30:00.000Z'))).toBe('2026-01-02')
  })

  it('applies the daylight-saving transition in Warsaw', () => {
    expect(getWarsawDate(new Date('2026-03-29T22:30:00.000Z'))).toBe('2026-03-30')
  })
})
