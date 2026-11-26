import { describe, expect, it } from 'vitest'
import { juzInTest, juzPageRange, knownPages, TOTAL_PAGES } from './quran'
import { finishEstimate } from './StudentExtras'

describe('Quran map', () => {
  it('reads juz numbers from test names', () => {
    expect(juzInTest('Juz 5 Test')).toEqual([5])
    expect(juzInTest(' Juz 1-5 Test')).toEqual([1, 2, 3, 4, 5])
    expect(juzInTest('5 Juz Test')).toEqual([5])
    expect(juzInTest('Test')).toEqual([])
  })

  it('adds every page of a passed juz to the map', () => {
    const [start, end] = juzPageRange(30)
    const known = knownPages([1, 2], [30])
    expect(known.size).toBe(2 + (end - start + 1))
    expect(juzPageRange(30)[1]).toBe(TOTAL_PAGES)
  })
})

describe('Finish the Quran', () => {
  const from = new Date(2026, 10, 26) // 26 Nov 2026

  it('works out years and months at a weekly pace', () => {
    // 520 pages at 2.5 a week = 208 weeks = 4 years at 52 weeks a year
    const e = finishEstimate(520, 2.5, 52, from)
    expect(e.weeks).toBe(208)
    expect(e.years).toBe(4)
    expect(e.months).toBe(0)
    expect(e.date.getFullYear()).toBe(2030)
  })

  it('takes longer when only class weeks count', () => {
    const every = finishEstimate(300, 5, 52, from)
    const classOnly = finishEstimate(300, 5, 30, from)
    expect(every.weeks).toBe(60)
    expect(every.years * 12 + every.months).toBe(14)
    expect(classOnly.years * 12 + classOnly.months).toBe(24)
  })
})
