import { describe, expect, it } from 'vitest'
import { buildTermView } from './model'
import type { Line, Week } from './rules'
import type { TermPayload } from './types'
import { isWeekFilled, isWeekRecorded, teacherCanEditWeek, weekSummaryColour } from './weekly'

// Feedback 09/12/2026: "Done" on the Weekly Record and the Overview colours.

const S = 'stu-1'
const line = (id: string, type: Line['type'], sort: number, has_done = true): Line => ({
  id,
  student_id: S,
  label: id,
  type,
  sort_order: sort,
  has_done,
  done_label: null,
})
const weeks: Week[] = Array.from({ length: 10 }, (_, i) => ({
  week_number: i + 1,
  class_date: new Date(Date.UTC(2026, 9, 13 + i * 7)).toISOString().slice(0, 10),
  cancelled: false,
}))
const result = (line_id: string, week: number, value: string) => ({
  line_id,
  week,
  value,
  initials: 'SA',
  note: null,
  updated_by: 'Teacher (SA)',
})

function studentWith(results: ReturnType<typeof result>[], absentWeek?: number, doneWeeks: number[] = []) {
  const payload: TermPayload = {
    term: { id: 1, group_id: 1, name: 'Term 7', start_date: weeks[0].class_date, archived: false },
    weeks,
    students: [
      {
        id: S,
        code: 'S01',
        display_name: 'Student 01',
        status: 'active',
        notes: null,
        overall_target: null,
        is_teacher: false,
        pages_before: 0,
        projected_override: null,
        paid: true,
        exception_from: null,
        exception_until: null,
      },
    ],
    lines: [
      line('nh', 'new_hifdh', 1),
      line('pp', 'planned_pages', 2, false),
      line('prev', 'prev5', 3),
      line('taj', 'tajweed', 4),
      line('rev', 'revision', 5),
      line('tests', 'juz_tests', 6),
    ],
    targets: [
      ...weeks.map((w) => ({ line_id: 'pp', week: w.week_number, plan: '2', override: null })),
      ...weeks.map((w) => ({ line_id: 'rev', week: w.week_number, plan: '30 1st 1/2', override: null })),
      { line_id: 'tests', week: 9, plan: 'Juz 29 Test', override: null },
    ],
    results,
    attendance: absentWeek ? [{ student_id: S, week: absentWeek, absent: true, initials: 'SA' }] : [],
    pairs: [],
    notes: [],
    selfchecks: [],
    done: doneWeeks.map((week) => ({ student_id: S, week, done_by: 'Teacher (SA)' })),
  }
  return buildTermView(payload, '2026-12-08').students[0]
}

describe('a student is done for the week (Weekly Record, feedback 10/12/2026)', () => {
  it('stays in To do with everything filled in until someone taps Mark as done', () => {
    const sv = studentWith([result('nh', 8, '2'), result('prev', 8, 'Y')])
    expect(isWeekFilled(sv, 8)).toBe(true)
    expect(isWeekRecorded(sv, 8)).toBe(false)
  })

  it('is done once marked done, whatever is filled in', () => {
    expect(isWeekRecorded(studentWith([], undefined, [8]), 8)).toBe(true)
    expect(isWeekRecorded(studentWith([], undefined, [8]), 9)).toBe(false)
  })

  it('is done when the admin marks them absent', () => {
    expect(isWeekRecorded(studentWith([], 8), 8)).toBe(true)
  })
})

describe('Overview week colour', () => {
  it('is green for a full week, ignoring the student revision and the Juz tests line', () => {
    const sv = studentWith([result('nh', 8, '2'), result('prev', 8, 'Y')])
    expect(weekSummaryColour(sv, 8)).toBe('green')
  })

  it('stays blank while only one green item is in', () => {
    const sv = studentWith([result('nh', 8, '2')])
    expect(weekSummaryColour(sv, 8)).toBe('none')
  })

  it('shows amber for fewer pages than the target, and red for an N, straight away', () => {
    expect(weekSummaryColour(studentWith([result('nh', 8, '1')]), 8)).toBe('amber')
    expect(weekSummaryColour(studentWith([result('nh', 8, '2'), result('prev', 8, 'N')]), 8)).toBe('red')
  })

  it('shows red for an absent week', () => {
    expect(weekSummaryColour(studentWith([], 8), 8)).toBe('red')
  })

  it('shows a test due in a test week until it is marked', () => {
    expect(weekSummaryColour(studentWith([]), 9)).toBe('test-due')
    expect(weekSummaryColour(studentWith([result('nh', 9, '2'), result('prev', 9, 'Y'), result('tests', 9, 'Pass')]), 9)).toBe('test-pass')
  })
})

describe('which weeks a teacher can change (feedback 10/12/2026)', () => {
  // Week 8 is Tue 1 Dec, week 9 is Tue 8 Dec 2026.
  it('opens a week from its class day until 2 days after it', () => {
    expect(teacherCanEditWeek(weeks, 9, '2026-12-08')).toBe(true)
    expect(teacherCanEditWeek(weeks, 8, '2026-12-03')).toBe(true)
    expect(teacherCanEditWeek(weeks, 8, '2026-12-04')).toBe(false)
  })

  it('keeps earlier and future weeks closed', () => {
    expect(teacherCanEditWeek(weeks, 7, '2026-12-08')).toBe(false)
    expect(teacherCanEditWeek(weeks, 10, '2026-12-08')).toBe(false)
  })

  it('keeps week 1 closed before its class day', () => {
    expect(teacherCanEditWeek(weeks, 1, '2026-10-12')).toBe(false)
    expect(teacherCanEditWeek(weeks, 1, '2026-10-13')).toBe(true)
  })
})
