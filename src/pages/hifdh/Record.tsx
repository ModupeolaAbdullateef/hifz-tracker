import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorBanner } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { formatUKDate } from '../../lib/dates'
import { colourClass } from '../../hifdh/components'
import type { StudentView } from '../../hifdh/model'
import { CurrentJuz, entryColour, ScheduleTest } from '../../hifdh/StaffCells'
import { currentWeekNumber, isRevisionLine } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import WeekScreen from '../../hifdh/WeekScreen'
import { overallTarget, plannedPages, testThisWeek, weeklyPagesText } from '../../hifdh/weekly'
import { Icon, PageHead } from '../../ui'

type Show = 'all' | 'todo' | 'done'

/**
 * T2 / T10: the Weekly Record. A list of students for the week; tapping a
 * name opens that student alone (point 39), with only the week and date
 * above their lines (points 27-28).
 */
export default function Record() {
  const { isAdmin } = useAuth()
  const { view, term, group, today, initials, setInitials } = useTerm()
  const weeks = view?.payload.weeks ?? []
  const [params, setParams] = useSearchParams()
  const openId = params.get('s')
  const weekParam = Number(params.get('w')) || null
  const [filter, setFilter] = useState('')
  const [show, setShow] = useState<Show>('all')

  const week = weekParam && weeks.some((w) => w.week_number === weekParam) ? weekParam : weeks.length ? currentWeekNumber(weeks, today) : null

  function setQuery(next: { s?: string | null; w?: number | null }, replace = false) {
    const p = new URLSearchParams(params)
    if (next.s !== undefined) {
      if (next.s) p.set('s', next.s)
      else p.delete('s')
    }
    if (next.w !== undefined) {
      if (next.w) p.set('w', String(next.w))
      else p.delete('w')
    }
    setParams(p, { replace })
  }

  const open = openId ? view?.byId.get(openId) : undefined

  // One student per screen: hide the top bar and filters while a student is open (points 27-28).
  useEffect(() => {
    document.body.classList.toggle('rec-focus', !!open)
    if (open) window.scrollTo(0, 0)
    return () => document.body.classList.remove('rec-focus')
  }, [open])

  const students = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return (view?.students ?? []).filter((s) => {
      if (q && !s.student.display_name.toLowerCase().includes(q) && !s.student.code.toLowerCase().includes(q)) return false
      if (week === null || show === 'all') return true
      return show === 'done' ? isRecorded(s, week) : !isRecorded(s, week)
    })
  }, [view, filter, show, week])

  const head = (sub?: string) => (
    <PageHead eyebrow={['Teaching', group?.name, term?.name].filter(Boolean).join(' · ')} title="Weekly Record" sub={sub} />
  )

  if (!term) {
    return (
      <>
        {head()}
        <EmptyState text={isAdmin ? 'No term yet. Create one under Set-up › Terms.' : 'No term has been set up for your group yet.'} />
      </>
    )
  }
  if (!view || week === null) return head()
  if (view.students.length === 0) {
    return (
      <>
        {head()}
        <EmptyState
          text={isAdmin ? 'No students in this term yet. Add them with Add a Student, or import the Excel sheets under Data › Import.' : 'No students in this term yet.'}
        />
      </>
    )
  }

  const wk = weeks.find((w) => w.week_number === week)!

  if (open) {
    return <StudentScreen sv={open} week={week} onBack={() => setQuery({ s: null })} onWeek={(w) => setQuery({ w }, true)} />
  }

  const done = view.students.filter((s) => isRecorded(s, week)).length

  return (
    <div className="rec-list-page">
      {head(`Week ${week} · ${formatUKDate(wk.class_date)}${wk.cancelled ? ' · no class this week' : ''} · ${done} of ${view.students.length} recorded`)}

      <div className="rec-toolbar no-print">
        <div className="field">
          <label htmlFor="rec-week">Week</label>
          <select id="rec-week" value={week} onChange={(e) => setQuery({ w: Number(e.target.value) }, true)}>
            {weeks.map((w) => (
              <option key={w.week_number} value={w.week_number}>
                Week {w.week_number} · {formatUKDate(w.class_date)}
                {w.cancelled ? ' (no class)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rec-initials">Initials</label>
          <input
            id="rec-initials"
            className="rec-initials"
            value={initials}
            maxLength={4}
            onChange={(e) => setInitials(e.target.value.toUpperCase())}
            title="Added to each result. Change it if someone else tested."
          />
        </div>
        <div className="field rec-find">
          <label htmlFor="rec-filter">Find</label>
          <input id="rec-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Name or ID" />
        </div>
        <div className="viewtoggle" role="group" aria-label="Show">
          {(
            [
              ['all', 'All'],
              ['todo', 'To do'],
              ['done', 'Done'],
            ] as [Show, string][]
          ).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {students.length === 0 && <EmptyState text={show === 'todo' ? 'Everyone is recorded for this week.' : 'Nobody matches.'} />}

      <ul className="rec-list">
        {students.map((sv) => (
          <li key={sv.student.id}>
            <StudentRow sv={sv} week={week} onOpen={() => setQuery({ s: sv.student.id, w: week })} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function isRecorded(sv: StudentView, week: number): boolean {
  if (sv.absentWeeks.has(week)) return true
  const doneLines = sv.lines.filter((l) => l.has_done && !isRevisionLine(l))
  return doneLines.length > 0 && doneLines.some((l) => sv.cells.get(l.id)?.find((c) => c.week === week)?.result)
}

function StudentRow({ sv, week, onOpen }: { sv: StudentView; week: number; onOpen: () => void }) {
  const absent = sv.absentWeeks.has(week)
  const juz = sv.juz.get(week)
  const recorded = isRecorded(sv, week)
  const test = testThisWeek(sv, week)
  return (
    <button type="button" className={`rec-row ${recorded ? 'is-done' : ''}`} onClick={onOpen}>
      <span className="rec-row__main">
        <span className={`rec-row__name ${sv.student.is_teacher ? 'teacher-name' : ''}`}>{sv.student.display_name}</span>
        <span className="rec-row__sub">
          {sv.student.code}
          {juz ? ` · Juz ${juz}` : ''}
          {test ? ' · test due' : ''}
          {sv.student.status === 'left' ? ' · left' : ''}
        </span>
      </span>
      {absent ? (
        <span className="pill pill-crit">Absent</span>
      ) : (
        <span className="rec-dots" aria-hidden="true">
          {sv.lines
            .filter((l) => l.has_done && !isRevisionLine(l) && (l.type !== 'juz_tests' || test?.line.id === l.id))
            .map((l) => {
              const c = sv.cells.get(l.id)?.find((x) => x.week === week)
              return <span key={l.id} className={`rec-dot ${c?.result ? colourClass(entryColour(c)) : ''}`} />
            })}
        </span>
      )}
      <Icon name="chevron" className="ico rec-row__chev" />
    </button>
  )
}

/** One student, one week: what the teacher fills in, with the rest under More details. */
function StudentScreen({ sv, week, onBack, onWeek }: { sv: StudentView; week: number; onBack: () => void; onWeek: (w: number) => void }) {
  const { isAdmin } = useAuth()
  const { view, term, saveResult, setAbsent, saveWeekNote, initials, setInitials } = useTerm()
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const weeks = view?.payload.weeks ?? []
  const wk = weeks.find((w) => w.week_number === week)
  if (!wk || !term) return null
  const planned = plannedPages(sv, week)
  const target = overallTarget(sv)
  const weekly = weeklyPagesText(sv)

  const more = (
    <div className="wk-details">
      <div className="formrow">
        <div className="field">
          <label htmlFor="wk-initials">Your initials</label>
          <input
            id="wk-initials"
            className="rec-initials"
            value={initials}
            maxLength={4}
            onChange={(e) => setInitials(e.target.value.toUpperCase())}
            title="Added to each result. Change it if someone else tested."
          />
        </div>
        <CurrentJuz key={`${sv.student.id}-${week}`} sv={sv} weeks={weeks} fromWeek={week} compact onError={setError} />
      </div>
      <dl className="wk-facts">
        <div>
          <dt>ID</dt>
          <dd>{sv.student.code}</dd>
        </div>
        <div>
          <dt>Planned pages this week</dt>
          <dd>{planned ?? '—'}</dd>
        </div>
        {weekly && (
          <div>
            <dt>Usual pace</dt>
            <dd>{weekly}</dd>
          </div>
        )}
        {target && (
          <div>
            <dt>Overall target</dt>
            <dd>{target}</dd>
          </div>
        )}
        <div>
          <dt>Total memorised</dt>
          <dd>
            {sv.totals.totalMemorised} (expected {sv.totals.expectedByNow})
          </dd>
        </div>
        <div>
          <dt>Attendance</dt>
          <dd>{sv.totals.attendancePct === null ? '—' : `${sv.totals.attendancePct}%`}</dd>
        </div>
        <div>
          <dt>Lines</dt>
          <dd>{sv.lines.map((l) => l.label).join(' · ')}</dd>
        </div>
      </dl>
      <h4>Schedule a juz test</h4>
      <ScheduleTest
        sv={sv}
        weeks={weeks}
        defaultWeek={week}
        termId={term.id}
        onError={setError}
        onDone={(m) => {
          setError(null)
          setMsg(m)
        }}
      />
      {msg && <p className="wk-saved">{msg}</p>}
      {error && <ErrorBanner text={error} />}
      <p>
        <Link to={`/staff/student/${sv.student.id}`} className="linkbtn">
          Full record{isAdmin ? '' : ' (view only)'} →
        </Link>
      </p>
    </div>
  )

  return (
    <WeekScreen
      sv={sv}
      week={wk}
      weeks={weeks}
      mode="teacher"
      onBack={onBack}
      onWeek={onWeek}
      onResult={(lineId, value) => saveResult(lineId, week, value)}
      onAbsent={(on) => setAbsent(sv.student.id, week, on)}
      onWeekNote={(text) => saveWeekNote(sv.student.id, week, text)}
      more={more}
    />
  )
}
