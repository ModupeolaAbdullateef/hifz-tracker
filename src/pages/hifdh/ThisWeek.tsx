import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/LoadingAndEmpty'
import { formatUKDate } from '../../lib/dates'
import { currentWeekNumber, isRevisionLine } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import { PageHead, Panel } from '../../ui'

interface Item {
  id: string
  name: string
  detail?: string
}

export default function ThisWeek() {
  const { view, term, group, today } = useTerm()
  const weeks = view?.payload.weeks ?? []
  const [week, setWeek] = useState<number | null>(null)

  useEffect(() => {
    if (weeks.length && week === null) setWeek(currentWeekNumber(weeks, today))
  }, [weeks, week, today])

  if (!term || !view || week === null) return <EmptyState text="No term selected." />
  const wk = weeks.find((w) => w.week_number === week)

  const behind: Item[] = []
  const absent: Item[] = []
  const revisionNotDone: Item[] = []
  const testsDue: Item[] = []
  const testResults: Item[] = []

  for (const sv of view.students) {
    const id = sv.student.id
    const name = sv.student.display_name
    if (sv.totals.status === 'Behind') {
      behind.push({ id, name, detail: `${sv.totals.totalMemorised} of ${sv.totals.expectedByNow} expected` })
    }
    if (sv.absentWeeks.has(week)) absent.push({ id, name, detail: sv.exceptionWeeks.has(week) ? 'excused' : undefined })
    for (const line of sv.lines) {
      const c = sv.cells.get(line.id)?.find((x) => x.week === week)
      if (!c || c.cancelled) continue
      if (isRevisionLine(line) && c.target && !c.isTest && (c.kind === 'N' || (c.passed && c.kind === 'empty'))) {
        revisionNotDone.push({ id, name, detail: `${line.label}: ${c.target}${c.kind === 'N' ? ' (N)' : ''}` })
      }
      // T4: one juz test per student at a time, so a student is listed once.
      if (c.isTest && (c.kind === 'empty' || c.kind === 'absent') && !testsDue.some((x) => x.id === id)) {
        testsDue.push({ id, name, detail: c.target ?? '' })
      }
      if (c.isTest && (c.kind === 'pass' || c.kind === 'fail') && !testResults.some((x) => x.id === id)) {
        testResults.push({
          id,
          name,
          detail: `${c.target}: ${c.result?.value}${c.result?.initials ? ` (${c.result.initials})` : ''}${c.result?.note ? ` · ${c.result.note}` : ''}`,
        })
      }
    }
  }

  return (
    <div>
      <PageHead
        eyebrow={['Teaching', group?.name, term.name].filter(Boolean).join(' · ')}
        title="This week issues"
        sub={wk ? `Who needs attention in week ${week} (${formatUKDate(wk.class_date)}).` : undefined}
        actions={
          <select aria-label="Week" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w.week_number} value={w.week_number}>
                Week {w.week_number} · {formatUKDate(w.class_date)}
              </option>
            ))}
          </select>
        }
      />
      <div className="grid g3 summary-grid">
        <SummaryList title="Behind" accent="crit" items={behind} empty="Everyone is on track." />
        <SummaryList title="Absent" accent="warn" items={absent} empty="Nobody marked absent." />
        <SummaryList title="Revision not done" accent="info" items={revisionNotDone} empty="All revision done (or not yet due)." />
        <SummaryList title="Juz tests due" accent="test" items={testsDue} empty="No tests due." />
        <SummaryList title="Test results" accent="good" items={testResults} empty="No test results this week." />
      </div>
    </div>
  )
}

function SummaryList({ title, items, empty, accent }: { title: string; items: Item[]; empty: string; accent: string }) {
  return (
    <Panel title={title} count={items.length} accent={accent} flush>
      {items.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul className="list">
          {items.map((i, idx) => (
            <li key={`${i.id}-${idx}`}>
              <Link className="row" to={`/staff/student/${i.id}`}>
                <span className="ref">{i.name}</span>
                {i.detail && <span className="q">{i.detail}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
