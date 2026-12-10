import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorBanner } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { formatUKDate } from '../../lib/dates'
import { friendlySqlError, staffOwnRevision } from '../../hifdh/api'
import { colourClass, SyncStrip } from '../../hifdh/components'
import type { StudentView } from '../../hifdh/model'
import { CurrentJuz, entryColour } from '../../hifdh/StaffCells'
import { currentWeekNumber, isRevisionLine } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import WeekScreen from '../../hifdh/WeekScreen'
import { isWeekRecorded, testThisWeek } from '../../hifdh/weekly'
import { Icon, PageHead } from '../../ui'

type Show = 'all' | 'todo' | 'done'

/**
 * T2 / T10: the Weekly Record. A list of students for the week; tapping a
 * name opens that student alone (point 39), with only the week and date
 * above their lines (points 27-28).
 */
export default function Record() {
  const { isAdmin } = useAuth()
  const { view, term, group, groups, today, initials, setInitials, refresh } = useTerm()
  const weeks = view?.payload.weeks ?? []
  const [params, setParams] = useSearchParams()
  const openId = params.get('s')
  const weekParam = Number(params.get('w')) || null
  const [filter, setFilter] = useState('')
  const [show, setShow] = useState<Show>('all')

  const week =
    weekParam && weeks.some((w) => w.week_number === weekParam) ? weekParam : weeks.length ? currentWeekNumber(weeks, today) : null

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

  // Feedback 09/12/2026: fetch the latest entries when a student or another week is opened, or the list is shown again.
  useEffect(() => refresh(), [refresh, openId, weekParam])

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

  if (!isAdmin && groups.length === 0) {
    return (
      <>
        {head()}
        <EmptyState text="You have no open classes. If your class has ended, it has been archived by the admin." />
      </>
    )
  }
  if (!term) {
    return (
      <>
        {head()}
        <EmptyState text={isAdmin ? 'No term yet. Create one under Set-up › Terms.' : 'No term has been set up for this class yet.'} />
      </>
    )
  }
  if (!view || week === null) return head()
  if (view.students.length === 0) {
    return (
      <>
        {head()}
        <EmptyState
          text={
            isAdmin
              ? 'No students in this term yet. Add them with Add a Student, or import the Excel sheets under Data › Import.'
              : 'No students in this term yet.'
          }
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
      {head(
        `Week ${week} · ${formatUKDate(wk.class_date)}${wk.cancelled ? ' · no class this week' : ''} · ${done} of ${view.students.length} recorded`,
      )}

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

/** Feedback 10/12/2026: done only once a teacher or the admin taps "Mark as done" (or the admin marks Absent). */
const isRecorded = isWeekRecorded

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

/**
 * One student, one week: what the teacher fills in. No "More details"
 * (point 43): the full 10 weeks are on the student record page.
 */
function StudentScreen({ sv, week, onBack, onWeek }: { sv: StudentView; week: number; onBack: () => void; onWeek: (w: number) => void }) {
  const navigate = useNavigate()
  const { session, isAdmin } = useAuth()
  const { boot, view, term, readOnly, saveResult, setAbsent, setWeekDone, saveWeekNote, reloadTerm } = useTerm()
  const [error, setError] = useState<string | null>(null)
  // Post-live feedback 1: a teacher who is also a student writes their own revision here.
  const me = session?.teacher_id ? boot?.teachers.find((t) => t.id === session.teacher_id) : undefined
  const own = !readOnly && !!me?.student_id && me.student_id === sv.student.id
  const weeks = view?.payload.weeks ?? []
  const wk = weeks.find((w) => w.week_number === week)
  if (!wk || !term) return null

  return (
    <>
      {error && <ErrorBanner text={error} />}
      <WeekScreen
        sv={sv}
        week={wk}
        weeks={weeks}
        mode={readOnly ? 'view' : 'teacher'}
        onBack={onBack}
        onWeek={onWeek}
        onResult={(lineId, value) => saveResult(lineId, week, value)}
        canAbsent={isAdmin}
        onAbsent={(on) => setAbsent(sv.student.id, week, on)}
        onDone={
          readOnly
            ? undefined
            : async (done) => {
                await setWeekDone(sv.student.id, week, done)
                if (done) onBack()
              }
        }
        onWeekNote={(text) => saveWeekNote(sv.student.id, week, text)}
        status={readOnly ? undefined : <SyncStrip term={term.name} />}
        ownRevision={own}
        onRevision={
          own && session
            ? async (lineId, text) => {
                try {
                  await staffOwnRevision(session.token, lineId, week, text)
                } catch (e) {
                  throw new Error(friendlySqlError(e, 'hifdh-post-live.sql'))
                }
                await reloadTerm()
              }
            : undefined
        }
        onRecord={() => navigate(`/staff/student/${sv.student.id}`)}
        juzField={
          readOnly ? undefined : (
            <CurrentJuz key={`${sv.student.id}-${week}`} sv={sv} weeks={weeks} fromWeek={week} compact onError={setError} />
          )
        }
      />
    </>
  )
}
