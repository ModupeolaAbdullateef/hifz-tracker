import { describe, expect, it } from 'vitest'
import { buildTermView } from './model'
import type { Line } from './rules'
import { inJuz, reportBlocks, reportFigures } from './termReport'
import type { TermPayload, TermStudent } from './types'

const student = (id: string, extra: Partial<TermStudent> = {}): TermStudent => ({
  id, code: id, display_name: `Student ${id}`, status: 'active', notes: null, is_teacher: false, pages_before: 100,
  projected_override: null, paid: false, exception_from: null, exception_until: null, ...extra,
})
const line = (id: string, student_id: string, type: Line['type'], label = id): Line => ({ id, student_id, label, type, sort_order: 1, has_done: type !== 'planned_pages', done_label: null })
const res = (line_id: string, week: number, value: string) => ({ line_id, week, value, initials: null, note: null })
const weeks = ['2026-07-01', '2026-07-08', '2026-07-15', '2026-07-22'].map((class_date, i) => ({ week_number: i + 1, class_date, cancelled: i === 1 }))

const payload: TermPayload = {
  term: { id: 1, group_id: 1, name: 'Term 6', start_date: weeks[0].class_date, archived: false },
  weeks,
  students: [student('A', { paid: true }), student('B'), student('C', { status: 'left' })],
  lines: [line('nA', 'A', 'new_hifdh'), line('pA', 'A', 'planned_pages'), line('tA', 'A', 'juz_tests'), line('nB', 'B', 'new_hifdh'), line('pB', 'B', 'planned_pages'), line('nC', 'C', 'new_hifdh')],
  targets: [
    ...['pA', 'pB'].flatMap((l) => [1, 3, 4].map((week) => ({ line_id: l, week, plan: '5', override: null }))),
    { line_id: 'tA', week: 4, plan: 'Juz 29 Test', override: null },
  ],
  results: [res('nA', 1, '5'), res('nA', 3, '10'), res('nA', 4, '5'), res('tA', 4, 'Pass'), res('nB', 1, '4'), res('nC', 1, '6')],
  attendance: [{ student_id: 'B', week: 3, absent: true, initials: null }],
  pairs: [], notes: [], selfchecks: [],
}
const view = buildTermView(payload, '2026-08-01')

describe('term report figures (point 58)', () => {
  it('counts only pages from this term, and leaves out students marked left', () => {
    const f = reportFigures(view, false)
    expect(f).toMatchObject({ start: '2026-07-01', end: '2026-07-22', weeks: 3, students: 2, paid: 1, totalPages: 24, averagePages: 12, onTrack: 1, behind: 1, testsPassed: 1 })
    expect(f.attendancePct).toBe(83.5) // 100% and 67%
  })

  it('can include students marked left', () => {
    expect(reportFigures(view, true)).toMatchObject({ students: 3, totalPages: 30, averagePages: 10 })
  })

  it('turns pages into juz as the last report did', () => {
    expect(inJuz(15)).toBe(0.75)
  })

  it('leaves out empty sections and reads "-" lines as bullets', () => {
    const blocks = reportBlocks(reportFigures(view, false), { challenges: 'Two things:\n- Time\n\n- Space', feedback: '  ' }, 3, (d) => d)
    const headings = blocks.filter((b) => b.kind === 'heading').map((b) => b.text)
    expect(headings).toEqual(['Course overview', 'Participation and attendance', 'Memorisation outcomes', 'Challenges'])
    expect(blocks.slice(-3)).toEqual([{ kind: 'text', text: 'Two things:' }, { kind: 'bullet', text: 'Time' }, { kind: 'bullet', text: 'Space' }])
  })
})

describe('a weekly amount in the New Hifdh label is the target (point 51)', () => {
  it('is met from the lower number', () => {
    const p = { ...payload, lines: [line('n', 'A', 'new_hifdh', 'New Hifdh · 2-3 pages a week')], targets: [], results: [res('n', 1, '2'), res('n', 3, '1')] }
    const cells = buildTermView(p, '2026-08-01').byId.get('A')!.cells.get('n')!
    expect([cells[0].colour, cells[2].colour]).toEqual(['green', 'amber'])
  })
})
