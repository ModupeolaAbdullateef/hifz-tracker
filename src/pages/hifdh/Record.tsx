import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorBanner } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { formatUKDate } from '../../lib/dates'
import { colourClass, ColourLegend } from '../../hifdh/components'
import { selfCheckKey, type StudentView } from '../../hifdh/model'
import { CurrentJuz, entryColour, entryLines, ResultButton } from '../../hifdh/StaffCells'
import { currentWeekNumber, isRevisionLine, testJuz, type Line, type WeekCell } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import { Icon, PageHead, Stat } from '../../ui'

type Show = 'all' | 'todo' | 'done'

export default function Record() {
  const { isAdmin } = useAuth()
  const { view, term, group, today, initials, setInitials } = useTerm()
  const weeks = view?.payload.weeks ?? []
  const [week, setWeek] = useState<number | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (weeks.length && week === null) setWeek(currentWeekNumber(weeks, today))
  }, [weeks, week, today])

  const students = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return (view?.students ?? []).filter((s) => {
      if (q && !s.student.display_name.toLowerCase().includes(q) && !s.student.code.toLowerCase().includes(q)) return false
      if (week === null || show === 'all') return true
      return show === 'done' ? isRecorded(s, week) : !isRecorded(s, week)
    })
  }, [view, filter, show, week])

  const head = (sub?: string) => (
    <PageHead eyebrow={['Teaching', group?.name, term?.name].filter(Boolean).join(' · ')} title="Record" sub={sub} />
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
          text={isAdmin ? 'No students in this term yet. Add them under Students, or import the Excel sheets under Data › Import.' : 'No students in this term yet.'}
        />
      </>
    )
  }

  const wk = weeks.find((w) => w.week_number === week)
  const done = view.students.filter((s) => isRecorded(s, week)).length
  const absent = view.students.filter((s) => s.absentWeeks.has(week)).length
  const testsDue = view.students.filter((s) =>
    s.lines.some((l) => s.cells.get(l.id)?.some((c) => c.week === week && c.isTest && c.kind === 'empty')),
  ).length

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div>
      {head(`Week ${week} · ${wk ? formatUKDate(wk.class_date) : ''}${wk?.cancelled ? ' · no class this week' : ''}`)}

      <div className="stats">
        <Stat value={`${done}/${view.students.length}`} label="Recorded this week" tone={done === view.students.length ? 'good' : undefined} />
        <Stat value={view.students.length - done} label="Still to record" onClick={() => setShow('todo')} />
        <Stat value={absent} label="Absent" tone={absent ? 'crit' : undefined} />
        <Stat value={testsDue} label="Juz tests due" tone={testsDue ? 'warn' : undefined} />
      </div>

      <div className="rec-toolbar no-print">
        <div className="field">
          <label htmlFor="rec-week">Week</label>
          <select id="rec-week" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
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
        <button type="button" className="btn btn-sm" onClick={() => setOpen(open.size ? new Set() : new Set(students.map((s) => s.student.id)))}>
          {open.size ? 'Close all' : 'Open all'}
        </button>
      </div>

      {error && <ErrorBanner text={error} />}

      {students.length === 0 && <EmptyState text={show === 'todo' ? 'Everyone is recorded for this week.' : 'Nobody matches.'} />}

      {students.map((sv) => (
        <StudentCard
          key={sv.student.id}
          sv={sv}
          week={week}
          open={open.has(sv.student.id)}
          onToggle={() => toggle(sv.student.id)}
          onError={setError}
        />
      ))}
      <ColourLegend />
    </div>
  )
}

function isRecorded(sv: StudentView, week: number): boolean {
  if (sv.absentWeeks.has(week)) return true
  const doneLines = sv.lines.filter((l) => l.has_done)
  return doneLines.length > 0 && doneLines.some((l) => sv.cells.get(l.id)?.find((c) => c.week === week)?.result)
}

function StudentCard({
  sv,
  week,
  open,
  onToggle,
  onError,
}: {
  sv: StudentView
  week: number
  open: boolean
  onToggle: () => void
  onError: (e: string | null) => void
}) {
  const { setAbsent, view } = useTerm()
  const absent = sv.absentWeeks.has(week)
  const juz = sv.juz.get(week)
  const lines = entryLines(sv)
  const recorded = isRecorded(sv, week)

  async function run(fn: () => Promise<void>) {
    onError(null)
    try {
      await fn()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  return (
    <div className={`rec-student ${open ? 'is-open' : ''} ${recorded ? 'is-done' : ''}`}>
      <div className="rec-student__head">
        <button type="button" className="rec-student__name" onClick={onToggle} aria-expanded={open}>
          <Icon name="chevron" className="ico rec-chev" />
          <span>
            <span className={sv.student.is_teacher ? 'teacher-name' : ''}>{sv.student.display_name}</span>
            {sv.student.status === 'left' && <span className="chip chip--left"> Left</span>}
            <span className="rec-student__summary">
              {sv.student.code}
              {juz ? ` · Juz ${juz}` : ''}
              {sv.partners.length > 0 ? ` · partner: ${sv.partners.join(' & ')}` : ''}
            </span>
          </span>
        </button>
        <span className="rec-dots" aria-hidden="true">
          {lines
            .filter((l) => l.has_done)
            .map((l) => {
              const c = sv.cells.get(l.id)?.find((x) => x.week === week)
              return <span key={l.id} className={`rec-dot ${c ? colourClass(entryColour(c)) : ''}`} />
            })}
        </span>
        <button
          type="button"
          className={`btn btn-sm rec-absent-btn ${absent ? 'is-on' : ''}`}
          aria-pressed={absent}
          onClick={() => run(() => setAbsent(sv.student.id, week, !absent))}
        >
          Absent
        </button>
      </div>
      {open && !absent && (
        <div>
          <div className="rec-line rec-line--juz">
            <CurrentJuz sv={sv} weeks={view?.payload.weeks ?? []} fromWeek={week} compact onError={onError} />
          </div>
          {lines.map((line) => {
            const cell = sv.cells.get(line.id)?.find((c) => c.week === week)
            if (!cell) return null
            return <LineRow key={line.id} sv={sv} line={line} cell={cell} week={week} run={run} />
          })}
          <div className="rec-line rec-line--foot">
            <Link to={`/staff/student/${sv.student.id}`} className="linkbtn">
              Full record, targets and notes →
            </Link>
          </div>
        </div>
      )}
      {open && absent && <p className="rec-line muted">Marked absent for week {week}. Every item is recorded as Absent.</p>}
    </div>
  )
}

function LineRow({
  sv,
  line,
  cell,
  week,
  run,
}: {
  sv: StudentView
  line: Line
  cell: WeekCell
  week: number
  run: (fn: () => Promise<void>) => Promise<void>
}) {
  const { saveResult, saveTargets, view } = useTerm()
  const [part, setPart] = useState(cell.kind === 'part' ? cell.result?.value ?? '' : '')
  const value = cell.result?.value ?? ''

  if (cell.cancelled) return null

  if (!line.has_done) {
    return (
      <div className="rec-line">
        <span className="rec-line__label">{line.label}</span>
        <span>{cell.target ?? '—'}</span>
      </div>
    )
  }

  const set = (v: string) => run(() => saveResult(line.id, week, value === v ? '' : v))
  const selfChecked = sv.selfChecked.has(selfCheckKey(line.id, week))
  const passedJuz = cell.isTest && cell.kind === 'pass' ? testJuz(cell.target) : null
  const juzLine = sv.lines.find((l) => l.type === 'juz')
  const nextWeek = view?.payload.weeks.find((w) => w.week_number === week + 1)
  const colour = entryColour(cell)

  return (
    <div className={`rec-line rec-line--item ${colourClass(colour)}`}>
      <div className="rec-line__what">
        <span className="rec-line__label">{line.label}</span>
        {cell.target ? (
          <span className="rec-line__target">
            {isRevisionLine(line) && !cell.overridden && !cell.isTest ? 'Revise ' : ''}
            {cell.target}
          </span>
        ) : (
          <span className="muted small">no target</span>
        )}
        {cell.carried && cell.plan && cell.plan !== cell.target && <span className="rec-line__plan">Plan: {cell.plan}</span>}
        {selfChecked && <span className="rec-selfcheck">✓ Student says they revised with their partner</span>}
      </div>
      <div className="rec-buttons">
        {cell.isTest ? (
          <>
            <ResultButton label="Pass" on={value === 'Pass'} colour="test-pass" onClick={() => set('Pass')} />
            <ResultButton label="Fail" on={value === 'Fail'} colour="test-fail" onClick={() => set('Fail')} />
            <ResultButton label="Redo" on={value === 'Redo'} colour="test-fail" onClick={() => set('Redo')} />
          </>
        ) : (
          <>
            <ResultButton label="Y" on={value === 'Y'} colour="green" onClick={() => set('Y')} />
            <ResultButton label="N" on={value === 'N'} colour="red" onClick={() => set('N')} />
            <ResultButton label="Absent" on={/^absent$/i.test(value)} colour="red" onClick={() => set('Absent')} />
            <input
              className="rec-part"
              type="number"
              inputMode="decimal"
              step={0.25}
              min={0}
              placeholder="Part"
              aria-label={`${line.label} part done`}
              value={part}
              onChange={(e) => setPart(e.target.value)}
              onBlur={() => {
                if (part !== (cell.kind === 'part' ? value : '')) void run(() => saveResult(line.id, week, part))
              }}
            />
          </>
        )}
        {cell.result?.initials && <span className="rec-initials-tag">{cell.result.initials}</span>}
      </div>
      {passedJuz && juzLine && nextWeek && passedJuz > 1 && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => run(() => saveTargets(juzLine.id, 'plan', [{ week: week + 1, text: `Juz ${passedJuz - 1}` }]))}
        >
          Passed: set Juz {passedJuz - 1} from week {week + 1}
        </button>
      )}
    </div>
  )
}
