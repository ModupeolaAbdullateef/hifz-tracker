/**
 * A1: reads a "Record sheets - Brothers/Sisters.xlsx" workbook (layout in
 * section 8.3 of the brief) into the payload hf_import expects.
 *
 * Overview sheet: row 1 week numbers and row 2 dates in F-O; E = pages
 * before term; P-V = Excel's own totals (kept so the preview can show where
 * the portal's figures differ); T = student ID. Each student is a name row
 * followed by their lines, with "... done" rows under item lines.
 */
import type { WorkBook, WorkSheet } from 'xlsx'
import { compareNames, isAbsentWeek, splitValueAndInitials, type LineType } from './rules'

export interface ImportLine {
  label: string
  type: LineType
  has_done: boolean
  done_label: string | null
  targets: Record<string, string>
  results: Record<string, { value: string; initials: string | null; note?: string | null }>
}

export interface ImportStudent {
  code: string
  display_name: string
  pages_before: number
  absent_weeks: number[]
  lines: ImportLine[]
  notes: { author: string; text: string }[]
  /** Current juz from the name row (column D), e.g. "Juz 6". */
  current_juz?: string | null
  excel: { totalMemorised: number | null; expected: number | null; projected: number | null; status: string | null; weeksAbsent: number | null; attendance: number | null }
}

export interface ImportPreview {
  dates: string[]
  students: ImportStudent[]
  pairs: { pair_number: number; members: { code: string; revising: string | null }[] }[]
  issues: string[]
  counts: { students: number; lines: number; targets: number; results: number; notes: number; pairs: number }
}

const COL_LABEL_MAX = 3 // A-D
const COL_PAGES_BEFORE = 4 // E
const COL_WEEK_FIRST = 5 // F
const COL_WEEK_LAST = 14 // O
const COL_TOTAL = 15 // P
const COL_EXPECTED = 16 // Q
const COL_PROJECTED = 17 // R
const COL_STATUS = 18 // S
const COL_ID = 19 // T
const COL_ABSENT = 20 // U
const COL_ATTENDANCE = 21 // V

type Cell = string | number | boolean | Date | null

function text(v: Cell | undefined): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return isoDate(v)
  return String(v).trim()
}

/** One line label: the sheet uses a line break between the title and its detail. */
function cleanLabel(s: string): string {
  return s.split(/\r?\n/).map((p) => p.trim()).filter(Boolean).join(' · ')
}

/** A typed result such as "Y MMA", "`N" or "2.5". Stray symbols in front are dropped. */
function readResult(v: Cell): { value: string; initials: string | null } {
  const raw = (typeof v === 'number' ? String(v) : text(v)).replace(/^[^\w]+/, '')
  return splitValueAndInitials(raw)
}

/**
 * "Juz 5 Test - Pass", "Juz 5 Test PASS AB" -> plan "Juz 5 Test" and result Pass.
 * " Juz 1-5 Test" -> plan only.
 */
export function splitTestCell(raw: string): { plan: string; result: { value: string; initials: string | null } | null } {
  const t = raw.trim().replace(/\s+/g, ' ')
  const m = /^(.*\btest\b)\s*[-–:,]?\s*(pass(?:ed)?|fail(?:ed)?|redo)?\s*([A-Za-z]{2,4})?\s*$/i.exec(t)
  if (!m || !m[2]) return { plan: t, result: null }
  return { plan: m[1].trim(), result: splitValueAndInitials(m[2] + (m[3] ? ` ${m[3]}` : '')) }
}

/** Reads the sheet from A1 even when its used range starts further right (the real sheets start at B). */
function rowsFromA1(XLSX: typeof import('xlsx'), ws: WorkSheet): Cell[][] {
  const ref = ws['!ref']
  if (!ref) return []
  const r = XLSX.utils.decode_range(ref)
  const range = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: r.e })
  return XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, range, blankrows: true })
}

function num(v: Cell | undefined): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace('%', '').trim())
  return Number.isFinite(n) ? n : null
}

function isoDate(d: Date): string {
  // Excel dates arrive as local midnight; use local parts so the day doesn't shift.
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseDateCell(v: Cell | undefined): string | null {
  if (v instanceof Date) return isoDate(v)
  const s = text(v)
  const uk = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s)
  if (uk) {
    const y = uk[3].length === 2 ? `20${uk[3]}` : uk[3]
    return `${y}-${uk[2].padStart(2, '0')}-${uk[1].padStart(2, '0')}`
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  return null
}

export function inferLineType(label: string): LineType {
  const l = label.toLowerCase()
  if (/juz\s*tests?|^tests?$/.test(l)) return 'juz_tests'
  if (/^new\s*hif/.test(l)) return 'new_hifdh'
  if (/planned/.test(l)) return 'planned_pages'
  if (/^juz\b/.test(l)) return 'juz'
  if (/5\s*prev|previous\s*pages|prev(ious)?\s*5/.test(l)) return 'prev5'
  if (/previous\s*half|old\s*half/.test(l)) return 'half_revision'
  if (/^revision/.test(l)) return 'revision'
  if (/tajweed/.test(l)) return 'tajweed'
  return 'custom'
}

/** "Tajweed · With Dr. Md, Hafidh Md, …" -> "Tajweed": the teachers' names don't belong in the label. */
function lineLabel(raw: string, type: LineType): string {
  const label = cleanLabel(raw)
  if (type !== 'tajweed') return label
  const first = label.split(' · ')[0].trim()
  return /^tajweed/i.test(first) ? 'Tajweed' : first
}

/**
 * T4 (27/11/2026): juz tests live only on the Juz tests line. The sheets
 * often type the same test on New Hifdh and 5 previous pages in one week;
 * both become one test, with its Pass / Fail / Redo result.
 */
export function moveTestsToTestsLine(s: Pick<ImportStudent, 'lines'>): void {
  const found: { week: string; plan: string; result: ImportLine['results'][string] | null }[] = []
  for (const l of s.lines) {
    if (l.type === 'juz_tests') continue
    for (const [week, plan] of Object.entries(l.targets)) {
      if (!/\btest\b/i.test(plan)) continue
      const r = l.results[week]
      const testResult = r && /^(pass|fail|redo)$/i.test(r.value) ? r : null
      found.push({ week, plan, result: testResult })
      delete l.targets[week]
      if (testResult) delete l.results[week]
    }
  }
  if (found.length === 0) return
  let tests = s.lines.find((l) => l.type === 'juz_tests')
  if (!tests) {
    tests = { label: 'Juz tests', type: 'juz_tests', has_done: true, done_label: 'Test result', targets: {}, results: {} }
    const juzIdx = s.lines.findIndex((l) => l.type === 'juz')
    s.lines.splice(juzIdx >= 0 ? juzIdx + 1 : s.lines.length, 0, tests)
  }
  tests.has_done = true
  tests.done_label = tests.done_label ?? 'Test result'
  for (const f of found) {
    if (!tests.targets[f.week]) tests.targets[f.week] = f.plan
    if (f.result && !tests.results[f.week]) tests.results[f.week] = f.result
  }
}

const isDoneLabel = (label: string) => /\bdone\s*$/i.test(label) || /^test result/i.test(label)
const isComputedRow = (label: string) => /^revise this week/i.test(label)

function rowLabel(row: Cell[]): string {
  for (let c = 0; c <= COL_LABEL_MAX; c++) {
    const t = text(row[c])
    if (t) return t
  }
  return ''
}

function hasWeekValues(row: Cell[]): boolean {
  for (let c = COL_WEEK_FIRST; c <= COL_WEEK_LAST; c++) if (text(row[c])) return true
  return false
}

function findSheet(wb: WorkBook, pattern: RegExp): WorkSheet | null {
  const name = wb.SheetNames.find((n) => pattern.test(n))
  return name ? wb.Sheets[name] : null
}

/** Comments (including Excel threaded comments) by row index. */
function commentsByRow(ws: WorkSheet, decodeCell: (a: string) => { r: number; c: number }): Map<number, { author: string; text: string }[]> {
  const out = new Map<number, { author: string; text: string }[]>()
  for (const addr of Object.keys(ws)) {
    if (addr.startsWith('!')) continue
    const cell = ws[addr] as { c?: { a?: string; t?: string }[] }
    if (!cell?.c?.length) continue
    const { r } = decodeCell(addr)
    const list = out.get(r) ?? []
    for (const c of cell.c) {
      const t = (c.t ?? '')
        .replace(/^\[Threaded comment\][\s\S]*?Comment:\s*/i, '')
        // Old-style comments arrive with "Â" in front of ¼ ½ ¾.
        .replace(/Â(?=[ -¿])/g, '')
        .trim()
      const author = (c.a ?? '').replace(/^tc=.*$/, '').replace(/[^A-Za-z .'-]/g, '').trim() || 'MMA'
      if (t) list.push({ author, text: t })
    }
    out.set(r, list)
  }
  return out
}

export async function readWorkbook(file: File): Promise<WorkBook> {
  const XLSX = await import('xlsx')
  const buf = await file.arrayBuffer()
  return XLSX.read(buf, { cellDates: true })
}

export async function parseWorkbook(wb: WorkBook): Promise<ImportPreview> {
  const XLSX = await import('xlsx')
  const issues: string[] = []
  const ws = findSheet(wb, /overview/i) ?? wb.Sheets[wb.SheetNames[0]]
  const rows = rowsFromA1(XLSX, ws)
  const comments = commentsByRow(ws, XLSX.utils.decode_cell)

  // Row 1 = week numbers, row 2 = dates (F-O).
  const dates: string[] = []
  for (let c = COL_WEEK_FIRST; c <= COL_WEEK_LAST; c++) {
    const d = parseDateCell(rows[1]?.[c])
    if (d) dates.push(d)
  }
  if (dates.length === 0) issues.push('Could not read the class dates from row 2 (columns F-O).')

  const students: ImportStudent[] = []
  let current: ImportStudent | null = null
  let lastItem: ImportLine | null = null

  for (let r = 2; r < rows.length; r++) {
    const row = rows[r] ?? []
    const label = rowLabel(row)
    const id = text(row[COL_ID])

    if (id && label) {
      current = {
        code: id.toUpperCase(),
        display_name: label,
        pages_before: num(row[COL_PAGES_BEFORE]) ?? 0,
        absent_weeks: [],
        lines: [],
        notes: [],
        excel: {
          totalMemorised: num(row[COL_TOTAL]),
          expected: num(row[COL_EXPECTED]),
          projected: num(row[COL_PROJECTED]),
          status: text(row[COL_STATUS]) || null,
          weeksAbsent: num(row[COL_ABSENT]),
          attendance: (() => {
            const a = num(row[COL_ATTENDANCE])
            return a === null ? null : a <= 1 ? Math.round(a * 100) : Math.round(a)
          })(),
        },
      }
      students.push(current)
      lastItem = null
      for (const n of comments.get(r) ?? []) current.notes.push(n)

      // The real sheets put the main (New Hifdh) line on the name row itself:
      // its label in C, the current juz in D, and the amount done each week.
      // Excel counts this row towards Total memorised whatever its label says.
      const cLabel = text(row[2]) !== label ? text(row[2]) : ''
      const dJuz = text(row[3])
      if (/^juz\s*\d/i.test(dJuz)) current.current_juz = dJuz.replace(/\s+/g, ' ')
      if (cLabel || hasWeekValues(row)) {
        let nhLabel = cleanLabel(cLabel) || 'New Hifdh'
        if (/^revision/i.test(nhLabel)) {
          issues.push(`${label} (${current.code}): the main line on the name row is labelled “${nhLabel}” but holds the amount done each week; imported as “New Hifdh”.`)
          nhLabel = 'New Hifdh'
        }
        const line: ImportLine = { label: nhLabel, type: 'new_hifdh', has_done: true, done_label: 'New Hifdh done', targets: {}, results: {} }
        for (let c = COL_WEEK_FIRST; c <= COL_WEEK_LAST; c++) {
          const v = row[c]
          if (!text(v)) continue
          const week = String(c - COL_WEEK_FIRST + 1)
          const raw = typeof v === 'number' ? String(v) : text(v)
          if (/\btest\b/i.test(raw)) {
            const t = splitTestCell(raw)
            line.targets[week] = t.plan
            if (t.result?.value) line.results[week] = t.result
            continue
          }
          const res = readResult(v)
          if (res.value) line.results[week] = res
          else {
            // e.g. "2 1st 1/2" for a student tracked in juz portions: keep it as that week's plan.
            line.targets[week] = raw
            issues.push(`Row ${r + 1}, week ${week} (${label}): “${raw}” is not a result, kept as that week's plan on New Hifdh.`)
          }
        }
        current.lines.push(line)
        lastItem = line
      }
      continue
    }

    if (!label) {
      if (hasWeekValues(row)) issues.push(`Row ${r + 1}: has week values but no label, skipped.`)
      continue
    }
    if (!current) {
      if (hasWeekValues(row)) issues.push(`Row ${r + 1} (“${label}”): appears before the first student row, skipped.`)
      continue
    }
    for (const n of comments.get(r) ?? []) current.notes.push(n)
    if (isComputedRow(label)) continue // the portal recalculates these

    const weekCells = (fn: (week: number, v: Cell) => void) => {
      for (let c = COL_WEEK_FIRST; c <= COL_WEEK_LAST; c++) {
        const v = row[c]
        if (text(v)) fn(c - COL_WEEK_FIRST + 1, v)
      }
    }

    if (isDoneLabel(label)) {
      if (!lastItem) {
        issues.push(`Row ${r + 1} (“${label}”) for ${current.display_name}: done row with no line above it, skipped.`)
        continue
      }
      lastItem.has_done = true
      lastItem.done_label = cleanLabel(label)
      weekCells((week, v) => {
        const raw = typeof v === 'number' ? String(v) : text(v)
        const { value, initials } = readResult(v)
        if (!value) {
          issues.push(`Row ${r + 1}, week ${week} (${current!.display_name}): could not read “${raw}”.`)
          return
        }
        lastItem!.results[String(week)] = { value, initials }
      })
      continue
    }

    const type = inferLineType(label)
    const line: ImportLine = { label: lineLabel(label, type), type, has_done: false, done_label: null, targets: {}, results: {} }
    weekCells((week, v) => {
      const raw = typeof v === 'number' ? String(v) : text(v)
      if (/\btest\b/i.test(raw)) {
        // "Juz 5 Test - Pass": the plan and its result in one cell.
        const t = splitTestCell(raw)
        line.targets[String(week)] = t.plan
        if (t.result?.value) line.results[String(week)] = t.result
        return
      }
      line.targets[String(week)] = raw
    })
    current.lines.push(line)
    lastItem = line
  }

  // Blank template students ("New student 1") are left out.
  for (let i = students.length - 1; i >= 0; i--) {
    const s = students[i]
    const empty = s.lines.every((l) => Object.keys(l.results).length === 0 && Object.values(l.targets).every((t) => !t))
    if (/^new student\b/i.test(s.display_name) && empty) {
      issues.push(`${s.display_name} (${s.code}): blank template row, left out.`)
      students.splice(i, 1)
    }
  }

  for (const s of students) {
    for (const l of s.lines) {
      if (!l.has_done && Object.keys(l.results).length > 0) {
        l.has_done = true
        l.done_label = `${l.label} done`
      }
    }
    moveTestsToTestsLine(s)
    // Current juz (T5) goes in week 1 of the Juz line so every week shows it.
    const juzLine = s.lines.find((l) => l.type === 'juz')
    if (s.current_juz && juzLine && Object.keys(juzLine.targets).length === 0) juzLine.targets['1'] = s.current_juz
  }

  // A week marked Absent (with no other result) is an absent week.
  for (const s of students) {
    const done = s.lines.filter((l) => l.has_done)
    for (let w = 1; w <= Math.max(dates.length, 10); w++) {
      if (isAbsentWeek(done.map((l) => l.results[String(w)]?.value))) s.absent_weeks.push(w)
    }
    if (s.lines.length === 0) issues.push(`${s.display_name} (${s.code}): no lines found under their name.`)
  }

  const codes = new Set<string>()
  for (const s of students) {
    if (codes.has(s.code)) issues.push(`Student ID ${s.code} appears twice; the second one will overwrite the first.`)
    codes.add(s.code)
  }

  const pairs = parsePartners(wb, (w) => rowsFromA1(XLSX, w), students, issues)

  students.sort((a, b) => compareNames(a.display_name, b.display_name))
  const lines = students.flatMap((s) => s.lines)
  return {
    dates,
    students,
    pairs,
    issues,
    counts: {
      students: students.length,
      lines: lines.length,
      targets: lines.reduce((n, l) => n + Object.keys(l.targets).length, 0),
      results: lines.reduce((n, l) => n + Object.keys(l.results).length, 0),
      notes: students.reduce((n, s) => n + s.notes.length, 0),
      pairs: pairs.length,
    },
  }
}

/** Revision Partners tab: Pair, Student, Revising this round, Partner, Revising this round. */
function parsePartners(
  wb: WorkBook,
  toJson: (ws: WorkSheet) => Cell[][],
  students: ImportStudent[],
  issues: string[],
): ImportPreview['pairs'] {
  const ws = findSheet(wb, /partner/i)
  if (!ws) return []
  const rows = toJson(ws)
  const headerIdx = rows.findIndex((r) => r.some((c) => /^pair$/i.test(text(c))))
  if (headerIdx < 0) {
    issues.push('Revision Partners tab found, but no “Pair” header row.')
    return []
  }
  const header = rows[headerIdx].map((c) => text(c).toLowerCase())
  const pairCol = header.findIndex((h) => h === 'pair')
  const studentCol = header.findIndex((h) => h === 'student')
  const partnerCol = header.findIndex((h) => h === 'partner')
  const revCols = header.map((h, i) => (h.startsWith('revising') ? i : -1)).filter((i) => i >= 0)

  const key = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ')
  const byName = new Map(students.map((s) => [key(s.display_name), s.code]))
  const pairs = new Map<number, Map<string, string | null>>()

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r]
    const n = num(row[pairCol])
    if (n === null) continue
    const members = pairs.get(n) ?? new Map<string, string | null>()
    const add = (nameCell: Cell | undefined, revCell: Cell | undefined) => {
      const name = text(nameCell)
      if (!name) return
      const code = byName.get(key(name))
      if (!code) {
        issues.push(`Revision Partners row ${r + 1}: “${name}” doesn't match a student on the Overview.`)
        return
      }
      if (!members.has(code)) members.set(code, text(revCell) ? cleanLabel(text(revCell)) : null)
    }
    add(row[studentCol], row[revCols[0]])
    if (partnerCol >= 0) add(row[partnerCol], row[revCols[1]])
    pairs.set(n, members)
  }

  return [...pairs.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([pair_number, m]) => ({ pair_number, members: [...m.entries()].map(([code, revising]) => ({ code, revising })) }))
}
