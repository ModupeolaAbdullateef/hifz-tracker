import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { inferLineType, moveTestsToTestsLine, parseWorkbook, type ImportLine } from './importExcel'

// A small workbook laid out as section 8.3 describes the real record sheets.
function sampleWorkbook() {
  const dates = Array.from({ length: 10 }, (_, i) => new Date(2026, 9, 15 + i * 7))
  const blank = (n: number) => Array(n).fill(null)
  // Columns: A label, B-D blank, E pages before, F-O weeks, P total, Q expected, R projected, S status, T ID, U absent, V attendance
  const overview = [
    ['Name', null, null, null, 'Before', ...Array.from({ length: 10 }, (_, i) => i + 1), 'Total memorised', 'Expected by now', 'Total projected', 'Status', 'ID', 'Weeks absent', 'Attendance'],
    [null, null, null, null, null, ...dates],
    ['Student 01', null, null, null, 20, ...blank(10), 22.5, 22.5, 45, 'On track', 'B01', 1, 0.5],
    ['New Hifdh', null, null, null, null, '2.5', '2.5', '2.5', ...blank(7)],
    ['New Hifdh done', null, null, null, null, 'Y MMA', 'Absent', ...blank(8)],
    ['Planned pages', null, null, null, null, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5],
    ['Juz', null, null, null, null, 'Juz 30', ...blank(9)],
    ['Revision', null, null, null, null, '29 1st 1/4', '29 2nd 1/4', '29 3rd 1/4', ...blank(7)],
    ['Revise this week', null, null, null, null, '29 1st 1/4', ...blank(9)],
    ['Revision done', null, null, null, null, 'N AB', 'Absent', ...blank(8)],
    ['Juz tests', null, null, null, null, null, null, 'Juz 30 Test', ...blank(7)],
    ['Test result', null, null, null, null, null, null, 'Pass AB', ...blank(7)],
    ['Dr. Student 02', null, null, null, 0, ...blank(10), null, null, null, null, 'B02', 0, 1],
    ['Revision', null, null, null, null, '30 1st 1/2', ...blank(9)],
    ['Revision done', null, null, null, null, 'Y', ...blank(9)],
    [null, null, null, null, null, 'stray', ...blank(9)],
  ]
  const partners = [
    ['Pair', 'Student', 'Revising this round', 'Partner', 'Revising this round'],
    [1, 'Student 01', '29 1st 1/4', 'Dr. Student 02', '30 1st 1/2'],
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(overview, { cellDates: true }), 'Overview')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(partners), 'Revision Partners')
  // Round-trip through a real .xlsx file so dates and types behave like an uploaded workbook.
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return XLSX.read(buf, { cellDates: true })
}

describe('A1 Excel import', () => {
  it('reads dates, students, lines, targets, results, absences and partners', async () => {
    const p = await parseWorkbook(sampleWorkbook())
    expect(p.dates[0]).toBe('2026-10-15')
    expect(p.dates).toHaveLength(10)
    expect(p.students.map((s) => s.code)).toEqual(['B01', 'B02'])

    const s1 = p.students.find((s) => s.code === 'B01')!
    expect(s1.pages_before).toBe(20)
    expect(s1.excel.attendance).toBe(50)
    expect(s1.lines.map((l) => l.label)).toEqual(['New Hifdh', 'Planned pages', 'Juz', 'Revision', 'Juz tests'])
    const nh = s1.lines[0]
    expect(nh.type).toBe('new_hifdh')
    expect(nh.has_done).toBe(true)
    expect(nh.targets['1']).toBe('2.5')
    expect(nh.results['1']).toEqual({ value: 'Y', initials: 'MMA' })
    expect(s1.lines[1].has_done).toBe(false)
    expect(s1.lines[3].results['1']).toEqual({ value: 'N', initials: 'AB' })
    expect(s1.lines[4].results['3']).toEqual({ value: 'Pass', initials: 'AB' })
    // Week 2 is Absent on every line that has a value; the empty Juz tests line doesn't stop it counting.
    expect(s1.absent_weeks).toEqual([2])

    expect(p.pairs).toEqual([
      { pair_number: 1, members: [{ code: 'B01', revising: '29 1st 1/4' }, { code: 'B02', revising: '30 1st 1/2' }] },
    ])
    expect(p.issues.some((i) => i.includes('no label'))).toBe(true)
    expect(p.counts.students).toBe(2)
  })

  it('skips the computed "Revise this week" rows', async () => {
    const p = await parseWorkbook(sampleWorkbook())
    expect(p.students[0].lines.some((l) => /revise this week/i.test(l.label))).toBe(false)
  })

  it('works out line types from the labels used on the sheet', () => {
    expect(inferLineType('New Hifdh')).toBe('new_hifdh')
    expect(inferLineType('Planned pages')).toBe('planned_pages')
    expect(inferLineType('Juz')).toBe('juz')
    expect(inferLineType('5 previous pages')).toBe('prev5')
    expect(inferLineType('Revision')).toBe('revision')
    expect(inferLineType('Previous Half')).toBe('half_revision')
    expect(inferLineType('Old Half')).toBe('half_revision')
    expect(inferLineType('Juz tests')).toBe('juz_tests')
    expect(inferLineType('Tajweed · With Dr. Md or MMA')).toBe('tajweed')
    expect(inferLineType('1/2 page for Tajweed')).toBe('tajweed')
    expect(inferLineType('Istidraak')).toBe('custom')
  })
})

// The real sheets start at column B and put the New Hifdh line on the name row.
function realLayoutWorkbook() {
  const dates = Array.from({ length: 10 }, (_, i) => new Date(2026, 9, 15 + i * 7))
  const blank = (n: number) => Array(n).fill(null)
  const rows = [
    [null, null, null, null, null, ...Array.from({ length: 10 }, (_, i) => i + 1)],
    [null, 'Name', 'Target/Schedule', null, null, ...dates, 'Total Memorised', 'Expected by now', 'Total Projected', 'Status', 'ID', 'Weeks absent', 'Attendance'],
    [null, 'Student 01', 'New Hifdh - Juz 6\n2.5 pages a week', 'Juz 6', 3.5, 'Absent', 'Juz 5 Test - Pass', 2.5, '`N', ...blank(6), 2.5, 5, 25, 'Behind', 'B01', 1, 0.75],
    [null, null, 'Planned pages', null, null, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5],
    [null, null, 'Juz', null, null, ...blank(10)],
    [null, null, 'Revision - Juz 30\n1/4 juz a week', 'Juz 30', 'Juz,Hizb', null, '30 1st 1/4', '30 2nd 1/4', ...blank(7)],
    [null, null, 'Revision done', null, null, null, 'Y MMA', '`N', ...blank(7)],
    [null, 'Student 02', 'Revision - Juz 29', 'Juz 29', 0, 2, ...blank(9), 2, 0, 20, 'Behind', 'B02', 0, 1],
    [null, 'New student 1', null, null, null, ...blank(10), null, null, null, null, 'B38', 0, 1],
  ]
  const ws = XLSX.utils.aoa_to_sheet(rows, { cellDates: true })
  // Make the used range start at B, as Excel saves the real sheets.
  ws['!ref'] = ws['!ref']!.replace(/^A1/, 'B1')
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '7- 15-10-26 - 17-12-26')
  return XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { cellDates: true })
}

describe('A1 Excel import, real sheet layout', () => {
  it('reads columns from A even when the sheet starts at B', async () => {
    const p = await parseWorkbook(realLayoutWorkbook())
    expect(p.dates).toHaveLength(10)
    expect(p.dates[0]).toBe('2026-10-15')
    const s1 = p.students.find((s) => s.code === 'B01')!
    expect(s1.pages_before).toBe(3.5)
    expect(s1.current_juz).toBe('Juz 6')
  })

  it('imports the name row as the New Hifdh line, splitting test results', async () => {
    const p = await parseWorkbook(realLayoutWorkbook())
    const s1 = p.students.find((s) => s.code === 'B01')!
    const nh = s1.lines[0]
    expect(nh.type).toBe('new_hifdh')
    expect(nh.label).toBe('New Hifdh - Juz 6 · 2.5 pages a week')
    expect(nh.results['1']).toEqual({ value: 'Absent', initials: null })
    // T4: the test moves to the Juz tests line, with its result.
    const tests = s1.lines.find((l) => l.type === 'juz_tests')!
    expect(nh.targets['2']).toBeUndefined()
    expect(tests.targets['2']).toBe('Juz 5 Test')
    expect(tests.results['2']).toEqual({ value: 'Pass', initials: null })
    expect(nh.results['3']).toEqual({ value: '2.5', initials: null })
    expect(nh.results['4']).toEqual({ value: 'N', initials: null })
    expect(s1.absent_weeks).toEqual([1])
    expect(s1.lines.find((l) => l.type === 'juz')!.targets['1']).toBe('Juz 6')
    expect(s1.lines.find((l) => l.type === 'revision')!.results['2']).toEqual({ value: 'Y', initials: 'MMA' })
  })

  it('relabels a name-row line called Revision and leaves out blank template students', async () => {
    const p = await parseWorkbook(realLayoutWorkbook())
    const s2 = p.students.find((s) => s.code === 'B02')!
    expect(s2.lines[0]).toMatchObject({ label: 'New Hifdh', type: 'new_hifdh' })
    expect(p.students.some((s) => s.code === 'B38')).toBe(false)
    expect(p.issues.some((i) => i.includes('B38'))).toBe(true)
  })
})

describe('T4: juz tests only on the Juz tests line (27/11/2026)', () => {
  const line = (type: ImportLine['type'], label: string, targets: Record<string, string>, results: ImportLine['results'] = {}): ImportLine => ({
    label,
    type,
    has_done: true,
    done_label: `${label} done`,
    targets,
    results,
  })

  it('moves a test typed on two lines in one week to a single Juz tests line, with its result', () => {
    const s = {
      lines: [
        line('new_hifdh', 'New Hifdh', { '5': 'Juz 29 Test', '6': '2' }, { '5': { value: 'Pass', initials: 'MG' }, '6': { value: 'Y', initials: null } }),
        { ...line('juz', 'Juz', { '1': 'Juz 29' }), has_done: false, done_label: null },
        line('prev5', '5 previous pages', { '5': 'Juz 29 Test', '6': '5' }, { '5': { value: 'Pass', initials: 'MG' } }),
      ],
    }
    moveTestsToTestsLine(s)
    const tests = s.lines.filter((l) => l.type === 'juz_tests')
    expect(tests).toHaveLength(1)
    expect(s.lines[2]).toBe(tests[0]) // straight after the Juz line
    expect(tests[0].targets).toEqual({ '5': 'Juz 29 Test' })
    expect(tests[0].results['5']).toEqual({ value: 'Pass', initials: 'MG' })
    expect(s.lines[0].targets).toEqual({ '6': '2' })
    expect(s.lines[0].results).toEqual({ '6': { value: 'Y', initials: null } })
    expect(s.lines[3].targets).toEqual({ '6': '5' })
  })

  it('leaves a student with no tests alone', () => {
    const s = { lines: [line('new_hifdh', 'New Hifdh', { '1': '2' })] }
    moveTestsToTestsLine(s)
    expect(s.lines).toHaveLength(1)
  })
})
