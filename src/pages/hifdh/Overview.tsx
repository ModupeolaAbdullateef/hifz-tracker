import { useNavigate } from 'react-router-dom'
import { EmptyState } from '../../components/LoadingAndEmpty'
import { formatUKDate } from '../../lib/dates'
import { AttendanceText, ColourLegend, colourClass, StatusText } from '../../hifdh/components'
import type { StudentView } from '../../hifdh/model'
import { currentWeekNumber, type CellColour } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import { Icon, PageHead, Stat } from '../../ui'

/** One colour per student per week, for the collapsed row. */
function weekSummaryColour(sv: StudentView, week: number): CellColour {
  if (sv.absentWeeks.has(week)) return sv.exceptionWeeks.has(week) ? 'green' : 'red'
  const cells = sv.lines.filter((l) => l.has_done).map((l) => sv.cells.get(l.id)?.find((c) => c.week === week))
  const colours = cells.filter(Boolean).map((c) => c!.colour)
  if (cells.some((c) => c?.isTest && c.kind === 'empty')) return 'test-due'
  if (colours.includes('red')) return 'red'
  if (colours.includes('amber')) return 'amber'
  if (colours.includes('test-pass')) return 'test-pass'
  if (colours.length && colours.every((c) => c === 'green')) return 'green'
  return 'none'
}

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
  const { view, term, today, group } = useTerm()
  const navigate = useNavigate()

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
        <Stat value={avgAtt === null ? '—' : `${avgAtt}%`} label="Average attendance" tone={avgAtt !== null && avgAtt < 90 ? 'crit' : undefined} />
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
        <ColourLegend />
      </div>
    </div>
  )
}
