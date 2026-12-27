/**
 * The student record page grid (user stories 30/11/2026, point 42): the
 * only place the 10-week grid appears, for teachers, students and the admin.
 *
 * - Top: current juz, target and weekly pages once, with "12.5 / 25 pages" and
 *   On track / Behind. No Juz rows and no Planned pages row.
 * - Week headings: number and short date; the current week is outlined.
 * - An absent week is one grey "Absent" band down the whole column.
 * - One row per item: New Hifdh (pages done), Juz test (test and result in one
 *   cell), 5 previous pages (Y / N / Part), any Tajweed or extra line, then
 *   Revision as two lines: Suggested and Done by student.
 * - Five colours only (RecordLegend).
 */
import type { ReactNode } from 'react'
import { selfCheckKey, type StudentView } from './model'
import { isRevisionLine, type Line, type Week, type WeekCell } from './rules'
import { newHifdhLine, overallTarget, plannedPages, prevLine, tajweedLine, termProgress, weeklyPagesText } from './weekly'

/** The five colours of the record page. */
type Tone = 'done' | 'below' | 'not' | 'pass' | ''

interface GridCell {
  text: ReactNode
  tone: Tone
  title?: string
  /** The line the admin edits when tapping this cell. */
  lineId?: string
}

interface GridRow {
  key: string
  label: string
  sub?: string
  cell: (week: number) => GridCell
}

/** "2026-11-26" -> "26 Nov". */
export function shortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

function shortLabel(label: string): string {
  return label.split(/\s+[-–·]\s+/)[0].trim() || label
}

const cellAt = (sv: StudentView, line: Line | null | undefined, week: number): WeekCell | undefined =>
  line ? sv.cells.get(line.id)?.find((c) => c.week === week) : undefined

/** A recorded result (not the automatic Absent, which the band shows). */
function recorded(c: WeekCell | undefined): string | null {
  const v = c?.result?.value?.trim()
  if (!v || /^absent$/i.test(v)) return null
  return v
}

/** Y / N / Part for a done line. */
function yesNoCell(c: WeekCell | undefined, lineId: string): GridCell {
  const v = recorded(c)
  if (!c || !v) return { text: '', tone: '', lineId }
  if (c.kind === 'Y') return { text: 'Y', tone: 'done', lineId }
  if (c.kind === 'N') return { text: 'N', tone: 'not', lineId }
  if (c.kind === 'part') return { text: `Part ${v}`, tone: 'below', lineId }
  return { text: v, tone: '', lineId }
}

/** "Juz 29 Test" -> "Juz 29"; "5 Juz Test" -> "5 Juz". */
function testName(target: string | null): string {
  return (target ?? 'Juz test').replace(/\s*\btest\b\s*/i, ' ').trim() || 'Juz test'
}

/** The rows of the grid for one student, in the order of the mock-up. */
function buildRows(sv: StudentView): GridRow[] {
  const rows: GridRow[] = []

  const nh = newHifdhLine(sv)
  if (nh) {
    rows.push({
      key: 'nh',
      label: shortLabel(nh.label),
      sub: 'pages done',
      cell: (w) => {
        const c = cellAt(sv, nh, w)
        const v = recorded(c)
        if (!c || !v) return { text: '', tone: '', lineId: nh.id }
        const planned = plannedPages(sv, w)
        const text = c.kind === 'Y' && planned !== null ? fmt(planned) : v
        // Green when it meets the target, amber when lower (point 42).
        const tone: Tone = c.kind === 'Y' || c.colour === 'green' ? 'done' : 'below'
        return { text: c.kind === 'N' ? '0' : text, tone, lineId: nh.id }
      },
    })
  }

  // Juz test: one row, the test and its result in the same cell.
  const testsLine = sv.lines.find((l) => l.type === 'juz_tests')
  const hasAnyTest = sv.lines.some((l) => (sv.cells.get(l.id) ?? []).some((c) => c.isTest))
  if (testsLine || hasAnyTest) {
    rows.push({
      key: 'test',
      label: 'Juz test',
      cell: (w) => {
        for (const line of sv.lines) {
          const c = cellAt(sv, line, w)
          if (!c?.isTest) continue
          const name = testName(c.target)
          const v = recorded(c)
          if (!v) return { text: `${name} due`, tone: 'below', lineId: line.id }
          if (/^pass/i.test(v)) return { text: `${name} Pass`, tone: 'pass', lineId: line.id, title: c.result?.initials ? `Tested by ${c.result.initials}` : undefined }
          return { text: `${name} ${v}`, tone: 'not', lineId: line.id, title: c.result?.note ?? undefined }
        }
        return { text: '', tone: '', lineId: testsLine?.id }
      },
    })
  }

  const prev = prevLine(sv)
  if (prev) rows.push({ key: 'prev', label: shortLabel(prev.label), cell: (w) => yesNoCell(cellAt(sv, prev, w), prev.id) })

  const tajweed = tajweedLine(sv)
  if (tajweed) rows.push({ key: 'tajweed', label: shortLabel(tajweed.label), cell: (w) => yesNoCell(cellAt(sv, tajweed, w), tajweed.id) })

  // Any other line the teacher marks (e.g. an extra Istidraak line) keeps one row.
  const revisions = sv.lines.filter((l) => isRevisionLine(l))
  const shown = new Set([nh?.id, prev?.id, tajweed?.id, ...revisions.map((l) => l.id)])
  for (const line of sv.lines) {
    if (shown.has(line.id) || !line.has_done || line.type === 'juz_tests' || line.type === 'planned_pages' || line.type === 'juz') continue
    rows.push({ key: line.id, label: shortLabel(line.label), cell: (w) => yesNoCell(cellAt(sv, line, w), line.id) })
  }

  if (revisions.length > 0) {
    const first = revisions[0].id
    rows.push({
      key: 'rev-suggested',
      label: 'Revision',
      sub: 'suggested',
      cell: (w) => {
        const parts = revisions.map((l) => cellAt(sv, l, w)?.target?.trim()).filter((t): t is string => !!t)
        return {
          text: parts.length ? parts.map((p, i) => <span key={i} className="rg-stack">{p}</span>) : '',
          tone: '',
          lineId: first,
        }
      },
    })
    rows.push({
      key: 'rev-done',
      label: 'Revision',
      sub: 'done by student',
      cell: (w) => {
        const written = revisions.map((l) => sv.revisionText.get(selfCheckKey(l.id, w))).filter((t): t is string => !!t)
        const cells = revisions.map((l) => cellAt(sv, l, w))
        const marked = cells.map((c) => recorded(c)).filter((v): v is string => !!v)
        if (written.length) {
          const text = written.join(' · ')
          const not = cells.some((c) => c?.kind === 'N' && c.result?.updated_by !== 'Student')
          return { text: text.length > 42 ? `${text.slice(0, 40)}…` : text, title: text, tone: not ? 'not' : 'done', lineId: first }
        }
        if (marked.length === 0) return { text: '', tone: '', lineId: first }
        const c = cells.find((x) => recorded(x))
        const tone: Tone = c?.kind === 'Y' ? 'done' : c?.kind === 'N' ? 'not' : c?.kind === 'part' ? 'below' : ''
        return { text: marked[0], tone, lineId: first }
      },
    })
  }

  return rows
}

/** The current juz: this week's, else the latest one set. */
function juzNow(sv: StudentView, weeks: Week[], currentWeek: number): number | null {
  const now = sv.juz.get(currentWeek)
  if (now) return now
  let last: number | null = null
  for (const w of weeks) {
    if (currentWeek > 0 && w.week_number > currentWeek) break
    last = sv.juz.get(w.week_number) ?? last
  }
  return last
}

/** The line at the top: "Juz 6 · Target Juz 6+7 · 2.5 pages a week" and "12.5 / 25 pages · Behind". */
export function RecordSummary({ sv, weeks, currentWeek }: { sv: StudentView; weeks: Week[]; currentWeek: number }) {
  const juz = juzNow(sv, weeks, currentWeek)
  const target = overallTarget(sv)
  const weekly = weeklyPagesText(sv)
  const progress = termProgress(sv)
  const status = sv.totals.status
  return (
    <div className="rg-top">
      <div className="rg-top__main">
        <b>{juz ? `Juz ${juz}` : 'Juz not set'}</b>
        {target && <span> · Target {target}</span>}
        {weekly && <span> · {weekly}</span>}
      </div>
      <div className="rg-top__side">
        <span className="num">
          {fmt(progress.done)} / {fmt(progress.target)} pages this term
        </span>
        {status && (
          <>
            {' · '}
            <b className={status === 'Behind' ? 'rg-behind' : 'rg-ontrack'}>{status}</b>
          </>
        )}
      </div>
    </div>
  )
}

export function RecordGrid({
  sv,
  weeks,
  currentWeek,
  onOpen,
  summary = true,
}: {
  sv: StudentView
  weeks: Week[]
  /** 0 for a past term (no week outlined). */
  currentWeek: number
  /** Admin only: tap a cell to edit it (A12). */
  onOpen?: (lineId: string, week: number) => void
  summary?: boolean
}) {
  const rows = buildRows(sv)
  const bandOf = (w: Week): string | null => (w.cancelled ? 'No class' : sv.absentWeeks.has(w.week_number) ? 'Absent' : null)

  return (
    <div className="rg">
      {summary && <RecordSummary sv={sv} weeks={weeks} currentWeek={currentWeek} />}
      {rows.length === 0 ? (
        <p className="muted">No lines yet.</p>
      ) : (
        <div className="hf-grid-wrap">
          <table className="rg-table">
            <thead>
              <tr>
                <th className="rg-label">Week</th>
                {weeks.map((w) => (
                  <th key={w.week_number} data-current={w.week_number === currentWeek || undefined}>
                    <span className="rg-wk">{w.week_number}</span>
                    <small>{shortDate(w.class_date)}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={row.key} className={ri === rows.length - 1 ? 'rg-last' : undefined}>
                  <th scope="row" className="rg-label">
                    {row.label}
                    {row.sub && <small>{row.sub}</small>}
                  </th>
                  {weeks.map((w) => {
                    const band = bandOf(w)
                    const current = w.week_number === currentWeek || undefined
                    if (band) {
                      if (ri > 0) return null
                      return (
                        <td
                          key={w.week_number}
                          rowSpan={rows.length}
                          className={`rg-band ${w.cancelled ? 'rg-band--off' : ''}`}
                          data-current={current}
                        >
                          <span>{band}</span>
                        </td>
                      )
                    }
                    const c = row.cell(w.week_number)
                    const body = c.text || <span className="rg-empty" aria-hidden="true" />
                    return (
                      <td key={w.week_number} className={c.tone ? `rg-${c.tone}` : undefined} data-current={current} title={c.title}>
                        {onOpen && c.lineId ? (
                          <button
                            type="button"
                            className="rg-btn"
                            onClick={() => onOpen(c.lineId!, w.week_number)}
                            aria-label={`${row.label}${row.sub ? ` ${row.sub}` : ''}, week ${w.week_number}`}
                          >
                            {body}
                          </button>
                        ) : (
                          body
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RecordLegend />
    </div>
  )
}

/** Point 42: five colours only. */
export function RecordLegend() {
  return (
    <div className="rg-legend" aria-label="Colour key">
      <span className="rg-done">Done / meets target</span>
      <span className="rg-below">Below target / test due</span>
      <span className="rg-not">Not done</span>
      <span className="rg-pass">Test passed</span>
      <span className="rg-absent">Absent</span>
    </div>
  )
}
