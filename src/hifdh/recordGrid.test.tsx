import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { buildTermView } from './model'
import { RecordGrid, shortDate } from './RecordGrid'
import type { Line, Week } from './rules'
import type { TermPayload } from './types'

const S = 'stu-1'

function line(id: string, label: string, type: Line['type'], sort: number, has_done = true): Line {
  return { id, student_id: S, label, type, sort_order: sort, has_done, done_label: null }
}

const weeks: Week[] = Array.from({ length: 10 }, (_, i) => ({
  week_number: i + 1,
  class_date: new Date(Date.UTC(2026, 9, 15 + i * 7)).toISOString().slice(0, 10),
  cancelled: false,
}))

const result = (line_id: string, week: number, value: string, updated_by = 'Teacher (MMA)') => ({
  line_id,
  week,
  value,
  initials: 'MMA',
  note: null,
  updated_by,
})

/** The student of the mock-up (30/11/2026): absent in week 1, Juz 5 passed in week 2, Juz 1-5 due in week 9. */
const payload: TermPayload = {
  term: { id: 1, group_id: 1, name: 'Term 7', start_date: weeks[0].class_date, archived: false },
  weeks,
  students: [
    {
      id: S,
      code: 'B06',
      display_name: 'Student 06',
      status: 'active',
      notes: null,
      overall_target: 'Juz 6+7',
      is_teacher: false,
      pages_before: 0,
      projected_override: null,
      paid: true,
      exception_from: null,
      exception_until: null,
    },
  ],
  lines: [
    line('nh', 'New Hifdh', 'new_hifdh', 1),
    line('pp', 'Planned pages', 'planned_pages', 2, false),
    line('juz', 'Juz', 'juz', 3, false),
    line('prev', '5 previous pages', 'prev5', 4),
    line('rev1', 'Revision', 'revision', 5),
    line('rev2', 'Old Half', 'half_revision', 6),
    line('tests', 'Juz tests', 'juz_tests', 7),
  ],
  targets: [
    ...weeks.map((w) => ({ line_id: 'pp', week: w.week_number, plan: '2.5', override: null })),
    { line_id: 'juz', week: 1, plan: 'Juz 6', override: null },
    ...weeks.map((w) => ({ line_id: 'rev1', week: w.week_number, plan: '30 1st 1/2', override: null })),
    ...weeks.map((w) => ({ line_id: 'rev2', week: w.week_number, plan: '1 1st 1/2', override: null })),
    { line_id: 'tests', week: 2, plan: 'Juz 5 Test', override: null },
    { line_id: 'tests', week: 9, plan: 'Juz 1-5 Test', override: null },
  ],
  results: [
    result('nh', 1, 'Absent'),
    result('prev', 1, 'Absent'),
    result('nh', 4, '5.5'),
    result('prev', 2, 'N'),
    result('tests', 2, 'Pass'),
    result('rev1', 3, 'Y', 'Student'),
  ],
  attendance: [{ student_id: S, week: 1, absent: true, initials: 'MMA' }],
  pairs: [],
  notes: [],
  selfchecks: [{ line_id: 'rev1', week: 3, checked_at: '2026-10-30T10:00:00Z', text: 'Revised 30 1st 1/2 with my partner' }],
}

function render(currentWeek = 7) {
  const sv = buildTermView(payload, '2026-11-26').students[0]
  return renderToStaticMarkup(<RecordGrid sv={sv} weeks={weeks} currentWeek={currentWeek} />)
}

describe('student record grid (point 42)', () => {
  it('shows the juz and target once at the top, with no Juz or Planned pages rows', () => {
    const html = render()
    expect(html).toContain('Juz 6')
    expect(html).toContain('Target Juz 6+7')
    expect(html).toContain('2.5 pages a week')
    expect(html).not.toContain('>Planned pages<')
    expect(html).not.toMatch(/<th[^>]*class="rg-label"[^>]*>Juz<\/th>/)
  })

  it('has one row per item and two revision lines', () => {
    const html = render()
    const rows = [...html.matchAll(/<th scope="row" class="rg-label">([^<]+)/g)].map((m) => m[1])
    expect(rows).toEqual(['New Hifdh', 'Juz test', '5 previous pages', 'Revision', 'Revision'])
    expect(html).toContain('<small>suggested</small>')
    expect(html).toContain('<small>done by student</small>')
  })

  it('draws an absent week as one grey band down the column', () => {
    const html = render()
    expect(html.match(/class="rg-band /g)?.length).toBe(1)
    expect(html).toContain('rowSpan="5"'.toLowerCase())
    expect(html).toContain('<span>Absent</span>')
  })

  it('puts the juz test and its result in the same cell', () => {
    const html = render()
    expect(html).toContain('Juz 5 Pass')
    expect(html).toContain('Juz 1-5 due')
  })

  it('stacks every revision block in the suggested cell and shows what the student wrote', () => {
    const html = render()
    expect(html).toContain('<span class="rg-stack">30 1st 1/2</span><span class="rg-stack">1 1st 1/2</span>')
    expect(html).toContain('Revised 30 1st 1/2 with my partner')
  })

  it('outlines the current week only', () => {
    const html = render(7)
    expect(html).toContain('26 Nov')
    expect(html.match(/<th data-current="true"/g)?.length).toBe(1)
  })

  it('formats short dates', () => {
    expect(shortDate('2026-11-26')).toBe('26 Nov')
  })
})
