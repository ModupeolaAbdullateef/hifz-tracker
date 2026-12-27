import { describe, expect, it, vi } from 'vitest'
import { leftOff } from './carryOver'
import type { TermPayload } from './types'

// Only the sums are tested: no database connection (GitHub has no settings at this step).
vi.mock('./api', () => ({}))

const payload = (id: number, start: string, before: number, result: string): TermPayload =>
  ({
    term: { id, group_id: 1, name: `Term ${id}`, start_date: start, archived: false },
    weeks: [{ week_number: 1, class_date: start, cancelled: false }],
    students: [{ id: 's', code: 'B01', display_name: 'A', status: 'active', pages_before: before }],
    lines: [
      { id: `n${id}`, term_id: id, student_id: 's', label: 'New Hifdh', type: 'new_hifdh', sort_order: 1, has_done: true, done_label: null },
      { id: `j${id}`, term_id: id, student_id: 's', label: 'Juz', type: 'juz', sort_order: 2, has_done: false, done_label: null },
    ],
    targets: [{ line_id: `j${id}`, week: 1, plan: `Juz ${id}`, override: null }],
    results: [{ line_id: `n${id}`, week: 1, value: result, initials: 'T', note: null, updated_by: 'T', updated_at: start }],
    attendance: [],
    pairs: [],
    notes: [],
    selfchecks: [],
  }) as unknown as TermPayload

const history = [payload(8, '2026-10-01', 12, '5'), payload(7, '2026-07-01', 10, '2')]

describe('leftOff', () => {
  it('carries the total and juz from the newest earlier term', () => {
    expect(leftOff(history, { id: 9, start_date: '2027-01-07' }, '2027-01-01')).toEqual({ pages: 17, juz: 8 })
  })
  it('ignores the term itself and later terms', () => {
    expect(leftOff(history, { id: 8, start_date: '2026-10-01' }, '2027-01-01')).toEqual({ pages: 12, juz: 7 })
  })
  it('uses the starting total when they were only in later terms', () => {
    expect(leftOff(history, { id: 5, start_date: '2026-01-01' }, '2027-01-01')).toEqual({ pages: 10, juz: null })
  })
  it('starts at 0 for a student with no terms', () => {
    expect(leftOff([], { id: 9, start_date: '2027-01-07' }, '2027-01-01')).toEqual({ pages: 0, juz: null })
  })
})
