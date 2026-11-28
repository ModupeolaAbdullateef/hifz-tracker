import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { EmptyState, ErrorBanner, SuccessBanner } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import {
  addNote,
  deleteLine,
  deleteNote,
  getMemorised,
  getStudentHistory,
  reorderLines,
  setEnrolment,
  upsertLine,
} from '../../hifdh/api'
import { ColourLegend, StudentSheet, TargetInput } from '../../hifdh/components'
import { CellDialog, CurrentJuz, EntrySheet, ScheduleTest } from '../../hifdh/StaffCells'
import { Icon, PageHead, Panel, Stat } from '../../ui'
import { buildTermView, type StudentView } from '../../hifdh/model'
import { currentWeekNumber, isRevisionLine, isTestText, LINE_TYPE_LABELS, type LineType } from '../../hifdh/rules'
import { useTerm } from '../../hifdh/TermContext'
import { passedJuz, QuranMap } from '../../hifdh/StudentExtras'
import { overallTarget } from '../../hifdh/weekly'
import type { TermPayload } from '../../hifdh/types'

export default function StudentPage() {
  const { studentId } = useParams<{ studentId: string }>()
  const { session, isAdmin } = useAuth()
  const { view, today, saveTargets, reloadTerm, term, group } = useTerm()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [allRows, setAllRows] = useState(false)
  const [cell, setCell] = useState<{ lineId: string; week: number } | null>(null)
  const closeCell = useCallback(() => setCell(null), [])
  const sv = studentId ? view?.byId.get(studentId) : undefined

  if (!view || !term) return <EmptyState text="No term selected." />
  if (!sv) return <EmptyState text="This student is not in the selected term. Pick another term at the top." />

  const weeks = view.payload.weeks
  const current = currentWeekNumber(weeks, today)

  async function run(fn: () => Promise<void>) {
    setError(null)
    setMsg(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  return (
    <div>
      <PageHead
        eyebrow={[sv.student.code, group?.name, term.name].filter(Boolean).join(' · ')}
        title={
          <>
            <span className={sv.student.is_teacher ? 'teacher-name' : ''}>{sv.student.display_name}</span>{' '}
            {sv.student.is_teacher && <span className="chip chip--teacher">Teacher</span>}{' '}
            {sv.student.status === 'left' && <span className="chip chip--left">Left</span>}
          </>
        }
        sub={[
          overallTarget(sv) ? `Target ${overallTarget(sv)}` : null,
          sv.partners.length > 0
            ? `Revision partner${sv.partners.length > 1 ? 's' : ''}: ${sv.partners.join(' & ')}`
            : 'Not paired for revision yet',
          isAdmin ? null : 'View only',
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <button className="btn btn-sm" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/staff/overview'))}>
              <Icon name="back" /> Back
            </button>
            <button className="btn btn-sm" onClick={() => window.print()}>
              <Icon name="print" /> Print / PDF
            </button>
          </>
        }
      />

      {error && <ErrorBanner text={error} />}
      {msg && <SuccessBanner text={msg} />}

      {isAdmin ? (
        <div className="g-juz">
          <Stats sv={sv} />
          <Panel className="no-print">
            <CurrentJuz key={`${sv.student.id}-${current}`} sv={sv} weeks={weeks} fromWeek={current} onError={setError} />
          </Panel>
        </div>
      ) : (
        <Stats sv={sv} />
      )}

      <Panel
        title="10-week record"
        extra={
          isAdmin && (
            <div className="viewtoggle no-print" role="group" aria-label="Rows shown">
              <button type="button" aria-pressed={!allRows} onClick={() => setAllRows(false)}>
                One row per item
              </button>
              <button type="button" aria-pressed={allRows} onClick={() => setAllRows(true)}>
                All rows
              </button>
            </div>
          )
        }
      >
        {allRows ? (
          <>
            <p className="field-hint no-print" style={{ marginBottom: 8 }}>
              Every row the rules use: Planned pages, the gold “Revise this week” suggestion and the “… done” rows. Type a plan straight
              into a cell.
            </p>
            <StudentSheet
              sv={sv}
              weeks={weeks}
              currentWeek={current}
              editable
              onPlan={(lineId, week, text) => run(() => saveTargets(lineId, 'plan', [{ week, text }]))}
              onOverride={(lineId, week, text) => run(() => saveTargets(lineId, 'override', [{ week, text }]))}
            />
          </>
        ) : (
          <>
            <p className="field-hint no-print" style={{ marginBottom: 8 }}>
              {isAdmin ? 'Tap a cell to set the plan and mark the result. ' : 'View only: results are added on the Weekly Record. '}
              Green done, amber part done, red not done or absent, gold a suggested revision portion or a test due.
            </p>
            <EntrySheet
              sv={sv}
              weeks={weeks}
              currentWeek={current}
              onOpen={isAdmin ? (lineId, week) => setCell({ lineId, week }) : undefined}
            />
          </>
        )}
        <ColourLegend />
      </Panel>

      {isAdmin && (
        <div className="grid g2 no-print" style={{ marginBottom: '1rem' }}>
        <FillLine sv={sv} weeks={weeks.map((w) => w.week_number)} run={run} />
        <Panel title="Schedule a juz test">
          <ScheduleTest
            sv={sv}
            weeks={weeks}
            defaultWeek={current}
            termId={term.id}
            onError={setError}
            onDone={(m) => {
              setError(null)
              setMsg(m)
            }}
          />
          <p className="field-hint" style={{ marginTop: 8 }}>
            A test goes on the Juz tests line in one week only and shows gold until a result is entered. It does not count towards
            “Expected by now”.
          </p>
        </Panel>
        </div>
      )}

      <StaffQuranMap key={sv.student.id} sv={sv} />
      <Notes sv={sv} run={run} />
      <History studentId={sv.student.id} currentTermId={term.id} />
      {isAdmin && session && (
        <details className="card setup-box no-print">
          <summary>
            <b>Set-up (admin)</b>
            <span className="muted small"> · pages before term, excused absence, paid, lines</span>
          </summary>
          <EnrolmentSettings key={sv.student.id} sv={sv} termId={term.id} run={run} onSaved={reloadTerm} />
          <LinesEditor sv={sv} termId={term.id} run={run} onSaved={reloadTerm} />
          <p className="field-hint">
            The overall target and the Quran memorisation grid are on the <Link to="/staff/admin/students">Students</Link> page (Edit).
          </p>
        </details>
      )}

      {cell && <CellDialog sv={sv} lineId={cell.lineId} week={cell.week} onClose={closeCell} onError={setError} />}
    </div>
  )
}

function Stats({ sv }: { sv: StudentView }) {
  const t = sv.totals
  return (
    <div className="stats stats--tight">
      <Stat value={t.totalMemorised} label="Total memorised" />
      <Stat value={t.expectedByNow} label="Expected by now" />
      <Stat value={t.totalProjected} label="Total projected" />
      <Stat value={t.status ?? '—'} label="Status" tone={t.status === 'Behind' ? 'crit' : t.status ? 'good' : undefined} />
      <Stat
        value={t.attendancePct === null ? '—' : `${t.attendancePct}%`}
        label="Attendance"
        tone={t.attendanceLow ? 'crit' : undefined}
        note={`${t.weeksAbsent} week${t.weeksAbsent === 1 ? '' : 's'} absent`}
      />
    </div>
  )
}

/** T3: fill a whole line at once, e.g. "2.5" every week. Tests are never filled forward (T4). */
function FillLine({ sv, weeks, run }: { sv: StudentView; weeks: number[]; run: (fn: () => Promise<void>) => Promise<void> }) {
  const { saveTargets } = useTerm()
  const lines = sv.lines.filter((l) => l.type !== 'juz' && l.type !== 'juz_tests')
  const [lineId, setLineId] = useState(lines[0]?.id ?? '')
  const [text, setText] = useState('')
  const [from, setFrom] = useState(1)
  const [warn, setWarn] = useState<string | null>(null)
  const line = lines.find((l) => l.id === lineId)
  if (lines.length === 0) return null
  return (
    <Panel title="Fill a whole line">
      <div className="formrow">
        <div className="field">
          <label htmlFor="fill-line">Line</label>
          <select id="fill-line" value={lineId} onChange={(e) => setLineId(e.target.value)}>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: 1, minWidth: 110 }}>
          <label htmlFor="fill-text">Every week</label>
          <TargetInput
            className=""
            value={text}
            revision={!!line && isRevisionLine(line)}
            ariaLabel="Target every week"
            placeholder="e.g. 2.5"
            onCommit={setText}
          />
        </div>
        <div className="field">
          <label htmlFor="fill-from">From week</label>
          <select id="fill-from" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </div>
        <button
          className="btn btn-primary"
          disabled={!lineId || !text.trim()}
          onClick={() => {
            if (isTestText(text)) {
              setWarn('A test goes into one week only. Use “Schedule a juz test” instead.')
              return
            }
            setWarn(null)
            void run(() => saveTargets(lineId, 'plan', weeks.filter((w) => w >= from).map((week) => ({ week, text: text.trim() }))))
          }}
        >
          Fill
        </button>
      </div>
      {warn && <p className="field-error">{warn}</p>}
    </Panel>
  )
}

function Notes({ sv, run }: { sv: StudentView; run: (fn: () => Promise<void>) => Promise<void> }) {
  const { session, isAdmin } = useAuth()
  const { reloadTerm } = useTerm()
  const [text, setText] = useState('')
  const weekNotes = [...sv.weekNotes.entries()].sort((a, b) => b[0] - a[0])
  if (!session) return null
  return (
    <div className="card">
      <h3 className="mt-0">Teacher notes</h3>
      <p className="field-hint">The student sees every teacher note on their own Weekly Record.</p>
      {sv.notes.length === 0 && weekNotes.length === 0 && <p className="muted">No notes yet.</p>}
      <ul className="note-list" style={{ listStyle: 'none', padding: 0 }}>
        {weekNotes.map(([week, n]) => (
          <li key={`w${week}`} className="note">
            <div className="note__head">
              <strong>Week {week}</strong>
              <span className="muted">{n.author}</span>
            </div>
            <p className="note__text">{n.text}</p>
          </li>
        ))}
        {sv.notes.map((n) => (
          <li key={n.id} className="note">
            <div className="note__head">
              <strong>{n.author}</strong>
              <span className="muted">{new Date(n.created_at).toLocaleDateString('en-GB')}</span>
            </div>
            <p className="note__text" style={{ whiteSpace: 'pre-line' }}>
              {n.text}
            </p>
            {isAdmin && (
              <div className="flex gap-2 no-print">
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    run(async () => {
                      await deleteNote(session.token, n.id)
                      await reloadTerm()
                    })
                  }
                >
                  Delete
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && (
        <form
          className="no-print"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await addNote(session.token, sv.student.id, text, true)
              setText('')
              await reloadTerm()
            })
          }}
        >
          <div className="field">
            <label htmlFor="note-text">Add a dated note</label>
            <textarea id="note-text" value={text} onChange={(e) => setText(e.target.value)} required />
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-sm">
              Add note
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

function EnrolmentSettings({
  sv,
  termId,
  run,
  onSaved,
}: {
  sv: StudentView
  termId: number
  run: (fn: () => Promise<void>) => Promise<void>
  onSaved: () => Promise<void>
}) {
  const { session } = useAuth()
  const s = sv.student
  const [pagesBefore, setPagesBefore] = useState(String(s.pages_before ?? 0))
  const [override, setOverride] = useState(s.projected_override === null ? '' : String(s.projected_override))
  const [paid, setPaid] = useState(s.paid)
  const [exFrom, setExFrom] = useState(s.exception_from ?? '')
  const [exUntil, setExUntil] = useState(s.exception_until ?? '')
  const [msg, setMsg] = useState<string | null>(null)
  if (!session) return null
  return (
    <div className="card no-print">
      <h3 className="mt-0">This term (admin)</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            await setEnrolment(session.token, {
              termId,
              studentId: s.id,
              pagesBefore: Number(pagesBefore) || 0,
              projectedOverride: override === '' ? null : Number(override),
              paid,
              exceptionFrom: exFrom || null,
              exceptionUntil: exUntil || null,
            })
            await onSaved()
            setMsg('Saved.')
          })
        }}
      >
        <div className="flex gap-3 flex-wrap">
          <div className="field">
            <label htmlFor="pb">Pages memorised before term</label>
            <input id="pb" type="number" step={0.5} value={pagesBefore} onChange={(e) => setPagesBefore(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="po">Total projected (override)</label>
            <input id="po" type="number" step={0.5} value={override} placeholder="Worked out" onChange={(e) => setOverride(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ef">Excused absence from</label>
            <input id="ef" type="date" value={exFrom} onChange={(e) => setExFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="eu">until</label>
            <input id="eu" type="date" value={exUntil} onChange={(e) => setExUntil(e.target.value)} />
          </div>
        </div>
        <p className="field-hint">During an excused period (e.g. on holiday), Absent shows green and doesn't count against attendance.</p>
        <label className="tick-box" style={{ marginBottom: 8 }}>
          <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
          <span>Paid this term</span>
        </label>
        <div className="flex gap-2" style={{ alignItems: 'center' }}>
          <button type="submit" className="btn btn-primary btn-sm">
            Save
          </button>
          {msg && <SuccessBanner text={msg} />}
        </div>
      </form>
    </div>
  )
}

const LINE_TYPES = Object.keys(LINE_TYPE_LABELS) as LineType[]

interface LineDraft {
  id: string | null
  label: string
  type: LineType
  has_done: boolean
  done_label: string
}

const EMPTY_LINE: LineDraft = { id: null, label: '', type: 'custom', has_done: true, done_label: '' }

function LinesEditor({
  sv,
  termId,
  run,
  onSaved,
}: {
  sv: StudentView
  termId: number
  run: (fn: () => Promise<void>) => Promise<void>
  onSaved: () => Promise<void>
}) {
  const { session } = useAuth()
  const [editing, setEditing] = useState<LineDraft>(EMPTY_LINE)
  if (!session) return null

  async function move(idx: number, dir: -1 | 1) {
    const ids = sv.lines.map((l) => l.id)
    const j = idx + dir
    if (j < 0 || j >= ids.length) return
    ;[ids[idx], ids[j]] = [ids[j], ids[idx]]
    await reorderLines(session!.token, ids)
    await onSaved()
  }

  return (
    <div className="card no-print">
      <h3 className="mt-0">Lines (admin)</h3>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Line</th>
              <th>Type</th>
              <th>Done row</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sv.lines.map((l, i) => (
              <tr key={l.id}>
                <td>{l.label}</td>
                <td>{LINE_TYPE_LABELS[l.type]}</td>
                <td>{l.has_done ? l.done_label || `${l.label} done` : '—'}</td>
                <td>
                  <div className="flex gap-1">
                    <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => run(() => move(i, -1))} aria-label="Move up">
                      ↑
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      disabled={i === sv.lines.length - 1}
                      onClick={() => run(() => move(i, 1))}
                      aria-label="Move down"
                    >
                      ↓
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditing({ id: l.id, label: l.label, type: l.type, has_done: l.has_done, done_label: l.done_label ?? '' })}>
                      Edit
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        if (window.confirm(`Delete the ${l.label} line and all its targets and results?`)) {
                          void run(async () => {
                            await deleteLine(session.token, l.id)
                            await onSaved()
                          })
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            await upsertLine(session.token, {
              id: editing.id,
              termId,
              studentId: sv.student.id,
              label: editing.label,
              type: editing.type,
              hasDone: editing.has_done,
              doneLabel: editing.done_label || null,
            })
            setEditing(EMPTY_LINE)
            await onSaved()
          })
        }}
      >
        <h4>{editing.id ? 'Edit line' : 'Add a line'}</h4>
        <div className="flex gap-3 flex-wrap">
          <div className="field">
            <label htmlFor="ln-label">Label</label>
            <input id="ln-label" value={editing.label ?? ''} onChange={(e) => setEditing({ ...editing, label: e.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="ln-type">Type</label>
            <select id="ln-type" value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value as LineType })}>
              {LINE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LINE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ln-done">Done row label</label>
            <input
              id="ln-done"
              value={editing.done_label ?? ''}
              placeholder={`${editing.label || 'Line'} done`}
              disabled={!editing.has_done}
              onChange={(e) => setEditing({ ...editing, done_label: e.target.value })}
            />
          </div>
        </div>
        <label className="tick-box" style={{ marginBottom: 8 }}>
          <input type="checkbox" checked={editing.has_done ?? true} onChange={(e) => setEditing({ ...editing, has_done: e.target.checked })} />
          <span>Has a “done” row (results are marked on it)</span>
        </label>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary btn-sm">
            {editing.id ? 'Save line' : 'Add line'}
          </button>
          {editing.id && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(EMPTY_LINE)}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

/** S6 / A2: earlier terms stay viewable as history. */
function History({ studentId, currentTermId }: { studentId: string; currentTermId: number }) {
  const { session } = useAuth()
  const { today } = useTerm()
  const [terms, setTerms] = useState<TermPayload[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!session) return null
  const earlier = terms?.filter((t) => t.term.id !== currentTermId) ?? []
  return (
    <div className="card no-print">
      <h3 className="mt-0">Earlier terms</h3>
      {terms === null ? (
        <button
          className="btn btn-ghost btn-sm"
          onClick={() =>
            getStudentHistory(session.token, studentId)
              .then(setTerms)
              .catch((e) => setError(e instanceof Error ? e.message : 'Could not load history.'))
          }
        >
          Show earlier terms
        </button>
      ) : earlier.length === 0 ? (
        <p className="muted">No earlier terms.</p>
      ) : (
        earlier.map((p) => {
          const v = buildTermView(p, today)
          const s = v.students[0]
          if (!s) return null
          return (
            <div key={p.term.id} style={{ marginBottom: 16 }}>
              <h4>
                {p.term.name} · {s.totals.totalMemorised} pages memorised · attendance {s.totals.attendancePct ?? '—'}%
              </h4>
              <StudentSheet sv={s} weeks={p.weeks} currentWeek={0} />
            </div>
          )
        })
      )}
      {error && <ErrorBanner text={error} />}
    </div>
  )
}

/** Staff: the student's Quran map, view only (A12). The admin edits it on the Students page. */
function StaffQuranMap({ sv }: { sv: StudentView }) {
  const { session } = useAuth()
  const [map, setMap] = useState<number[] | null>(null)
  const [missing, setMissing] = useState(false)
  const passed = passedJuz(sv)

  useEffect(() => {
    if (!session) return
    let alive = true
    getMemorised(session.token, sv.student.id)
      .then((pages) => alive && setMap(pages ?? []))
      .catch((e) => {
        if (!alive) return
        setMap([])
        if (/hf_get_memorised|function|schema cache/i.test(String(e?.message ?? e))) setMissing(true)
      })
    return () => {
      alive = false
    }
  }, [session, sv.student.id])

  if (map === null) return null
  return (
    <div style={{ marginBottom: '1rem' }}>
      <QuranMap
        map={map}
        passed={passed}
        emptyHint={
          missing
            ? 'Run supabase/hifdh-weekly-record.sql in Supabase to turn on the Quran map.'
            : 'No pages marked yet. The admin fills this in on the Add a Student form (or Edit on the Students page).'
        }
      />
    </div>
  )
}
