import { useEffect, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { EmptyState } from '../../../components/LoadingAndEmpty'
import { formatUKDate } from '../../../lib/dates'
import { AttendanceText } from '../../../hifdh/components'
import type { StudentView } from '../../../hifdh/model'
import { isWeekPassed, type Week } from '../../../hifdh/rules'
import { useTerm } from '../../../hifdh/TermContext'
import { Icon } from '../../../ui'

function mark(sv: StudentView, w: Week, today: string): { text: string; tone: string } {
  if (w.cancelled) return { text: '—', tone: 'cancelled' }
  if (sv.absentWeeks.has(w.week_number)) return sv.exceptionWeeks.has(w.week_number) ? { text: 'E', tone: 'c-amber' } : { text: 'A', tone: 'c-red' }
  return isWeekPassed(w, today) ? { text: 'P', tone: 'c-green' } : { text: '', tone: '' }
}

/** Point 50: weekly attendance for the ticked students, for the term chosen here or at the top. */
export default function Attendance() {
  const { view, term, terms, group, today, selectTerm } = useTerm()
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const termId = term?.id
  useEffect(() => setTicked(new Set()), [termId])

  if (!view || !term) return <EmptyState text="No term selected." />
  const students = view.students
  const weeks = view.payload.weeks
  const chosen = students.filter((s) => ticked.has(s.student.id))
  const all = students.length > 0 && chosen.length === students.length

  return (
    <AdminGuard>
      <div className="card no-print">
        <div className="field" style={{ maxWidth: 320 }}>
          <label htmlFor="at-term">Term</label>
          <select id="at-term" value={term.id} onChange={(e) => selectTerm(Number(e.target.value))}>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="pick-list">
          <legend>Students</legend>
          <label className="tick-box">
            <input type="checkbox" checked={all} onChange={() => setTicked(all ? new Set() : new Set(students.map((s) => s.student.id)))} />
            <b>Select all ({students.length})</b>
          </label>
          <div className="pick-list__grid">
            {students.map(({ student: s }) => (
              <label key={s.id} className="tick-box">
                <input
                  type="checkbox"
                  checked={ticked.has(s.id)}
                  onChange={() =>
                    setTicked((prev) => {
                      const next = new Set(prev)
                      if (!next.delete(s.id)) next.add(s.id)
                      return next
                    })
                  }
                />
                <span>
                  {s.display_name}
                  {s.status === 'left' ? ' (left)' : ''}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="button" className="btn btn-primary" disabled={chosen.length === 0} onClick={() => window.print()}>
          <Icon name="print" /> Print / PDF
        </button>
      </div>

      {chosen.length === 0 ? (
        <EmptyState text="Tick the students to include." />
      ) : (
        <div className="card ov-print">
          <h2 className="mt-0">
            {group?.name} attendance · {term.name}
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
                  <th>Weeks absent</th>
                  <th>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {chosen.map((sv) => (
                  <tr key={sv.student.id}>
                    <td className="ov-name">{sv.student.display_name}</td>
                    {weeks.map((w) => {
                      const m = mark(sv, w, today)
                      return (
                        <td key={w.week_number} className={m.tone}>
                          {m.text}
                        </td>
                      )
                    })}
                    <td>{sv.totals.weeksAbsent}</td>
                    <td>
                      <AttendanceText pct={sv.totals.attendancePct} low={sv.totals.attendanceLow} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="field-hint">
            P = present, A = absent, E = absent with permission (does not lower attendance), — = no class. A week counts from the day after
            the class.
          </p>
        </div>
      )}
    </AdminGuard>
  )
}
