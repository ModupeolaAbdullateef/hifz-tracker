import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { EmptyState } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { formatUKDate } from '../../lib/dates'
import { getJuzDone } from '../../hifdh/api'
import { AttendanceText, colourClass, StatusText } from '../../hifdh/components'
import type { StudentView } from '../../hifdh/model'
import { juzInTest } from '../../hifdh/quran'
import { currentWeekNumber } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import { weekSummaryColour } from '../../hifdh/weekly'
import { Icon, PageHead, Stat } from '../../ui'

function weekSummaryText(sv: StudentView, week: number): string {
  if (sv.absentWeeks.has(week)) return 'Abs'
  const nh = sv.lines.find((l) => l.type === 'new_hifdh')
  const c = nh ? sv.cells.get(nh.id)?.find((x) => x.week === week) : undefined
  if (!c) return ''
  if (c.kind === 'Y') return c.target ?? 'Y'
  if (c.kind === 'part') return c.result?.value ?? ''
  if (c.kind === 'N') return 'N'
  return ''
}

export default function Overview() {
  const { view, term, today, group, refresh } = useTerm()
  const navigate = useNavigate()
  // Feedback 09/12/2026: show the latest entries from every teacher when the Overview opens.
  useEffect(() => refresh(), [refresh])

  // Point 49: juz complete on the Quran map, or passed in a test in any term.
  const { session } = useAuth()
  const [juzDone, setJuzDone] = useState<Map<string, number[]> | null>(null)
  const termId = term?.id
  useEffect(() => {
    if (!session || !termId) return
    let alive = true
    setJuzDone(null)
    getJuzDone(session.token, termId)
      .then((rows) => {
        if (!alive) return
        setJuzDone(
          new Map(rows.map((r) => [r.student_id, [...new Set([...r.juz, ...r.passed.flatMap(juzInTest)])].sort((a, b) => a - b)] as const)),
        )
      })
      .catch(() => undefined) // Shown as a dash until hifdh-dec-2026.sql has been run.
    return () => {
      alive = false
    }
  }, [session, termId])

  if (!term || !view) return <EmptyState text="No term selected." />
  if (view.students.length === 0) return <EmptyState text="No students in this term yet." />

  const weeks = view.payload.weeks
  const current = currentWeekNumber(weeks, today)
  const active = view.students.filter((s) => s.student.status !== 'left')
  const atts = active.map((s) => s.totals.attendancePct).filter((x): x is number => x !== null)
  const avgAtt = atts.length ? Math.round(atts.reduce((a, b) => a + b, 0) / atts.length) : null

  return (
    <div className="ov-print">
      <PageHead
        eyebrow={['Teaching', group?.name, term.name].filter(Boolean).join(' · ')}
        title="Overview"
        sub={`Week ${current} of ${weeks.length}. Tap a name to open their Weekly Record for this week; teachers are shown in green.`}
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => window.print()}>
            <Icon name="print" /> Print (one page)
          </button>
        }
      />
      <div className="stats no-print">
        <Stat value={active.length} label="Students" />
        <Stat value={active.filter((s) => s.totals.status === 'On track').length} label="On track" tone="good" />
        <Stat value={active.filter((s) => s.totals.status === 'Behind').length} label="Behind" tone="crit" />
        <Stat
          value={avgAtt === null ? '—' : `${avgAtt}%`}
          label="Average attendance"
          tone={avgAtt !== null && avgAtt < 90 ? 'crit' : undefined}
        />
      </div>
      <h2 className="print-only" style={{ margin: '0 0 4px', fontSize: '12pt' }}>
        {group?.name} Overview · {term.name}
      </h2>

      <div className="hf-grid-wrap">
        <table className="ov-table">
          <thead>
            <tr>
              <th className="ov-name">Name</th>
              {weeks.map((w) => (
                <th key={w.week_number}>
                  {w.week_number}
                  <small>{formatUKDate(w.class_date).slice(0, 5)}</small>
                </th>
              ))}
              <th>Juz memorised</th>
              <th>Total memorised</th>
              <th>Expected by now</th>
              <th>Total projected</th>
              <th>Status</th>
              <th>Weeks absent</th>
              <th>Attendance</th>
            </tr>
          </thead>
          <tbody>
            {view.students.map((sv) => (
              <tr key={sv.student.id} className={sv.student.status === 'left' ? 'ov-left' : ''}>
                <td className="ov-name">
                  <button type="button" onClick={() => navigate(`/staff?s=${sv.student.id}&w=${current}`)}>
                    <span className={sv.student.is_teacher ? 'teacher-name' : ''}>{sv.student.display_name}</span>
                  </button>
                  {sv.student.status === 'left' && <span className="chip chip--left">left</span>}
                </td>
                {weeks.map((w) => (
                  <td
                    key={w.week_number}
                    className={w.cancelled ? 'cancelled' : colourClass(weekSummaryColour(sv, w.week_number))}
                    data-current={w.week_number === current}
                  >
                    {w.cancelled ? '—' : weekSummaryText(sv, w.week_number)}
                  </td>
                ))}
                <td className="ov-juz">{juzDone?.get(sv.student.id)?.join(', ') || '—'}</td>
                <td>{sv.totals.totalMemorised}</td>
                <td>{sv.totals.expectedByNow}</td>
                <td>{sv.totals.totalProjected}</td>
                <td>
                  <StatusText status={sv.totals.status} />
                </td>
                <td>{sv.totals.weeksAbsent}</td>
                <td>
                  <AttendanceText pct={sv.totals.attendancePct} low={sv.totals.attendanceLow} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="no-print">
        <div className="legend" aria-label="Colour key">
          <span className="c-green">New Hifdh target met</span>
          <span className="c-amber">Below target</span>
          <span className="c-red">Absent</span>
        </div>
        <p className="field-hint">
          Weeks are coloured by New Hifdh only. Total memorised, Expected by now and Total projected are in pages and include the pages
          memorised before this term. Juz memorised lists each juz that is complete on the Quran map or passed in a test.
        </p>
      </div>
    </div>
  )
}
