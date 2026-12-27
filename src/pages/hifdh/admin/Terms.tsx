import { useRef, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { EmptyState, ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { formatUKDate } from '../../../lib/dates'
import { addReplacement, DEC_SQL, deleteTerm, friendlySqlError, removeReplacement, updateTerm, updateWeek } from '../../../hifdh/api'
import { useTerm } from '../../../hifdh/TermContext'
import ClassDays from './ClassDays'
import Breaks from './Breaks'
import NewTerm from './NewTerm'
import TermStudents from './TermStudents'

/** A2: create and run 10-week terms for each group. */
export default function Terms() {
  const { session } = useAuth()
  const { group, terms, term, view, today, readOnly, selectTerm, reloadBoot, reloadTerm } = useTerm()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const editRef = useRef<HTMLDivElement>(null)

  if (!group) return <EmptyState text="No class selected." />
  if (readOnly) return <EmptyState text={`${group.name} has ended. Reopen it on the Archive page to change its terms.`} />

  async function run(fn: () => Promise<void>) {
    setError(null)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }

  return (
    <AdminGuard>
      <div className="card">
        <h2 className="mt-0">All {group.name} terms</h2>
        {terms.length === 0 ? (
          <p className="muted">No terms yet. Create the first one below.</p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Term</th>
                  <th>Starts</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {terms.map((t) => (
                  <tr key={t.id}>
                    <td>{t.id === term?.id ? <b>{t.name}</b> : t.name}</td>
                    <td>{formatUKDate(t.start_date)}</td>
                    <td>{t.archived ? 'Ended' : t.start_date > today ? 'Not started' : 'Current'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Edit ${t.name}`}
                        onClick={() => {
                          setError(null)
                          setMessage(null)
                          selectTerm(t.id)
                          editRef.current?.scrollIntoView({ behavior: 'smooth' })
                        }}
                      >
                        {t.id === term?.id ? 'Edit (open below)' : 'Edit'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div ref={editRef} />
      {error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}

      {/* Only once this term's own dates have loaded, never the last term's. */}
      {term && view?.payload.term.id === term.id && (
        <div className="card">
          <div className="flex-between flex-wrap gap-2">
            <h2 className="mt-0">Edit {term.name}</h2>
            <div className="flex gap-2">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  run(async () => {
                    if (!session) return
                    await updateTerm(session.token, term.id, null, !term.archived)
                    selectTerm(term.id)
                    await reloadBoot()
                    setMessage(term.archived ? `${term.name} is open again.` : `${term.name} has ended. Nothing was deleted, and you can reopen it.`)
                  })
                }
              >
                {term.archived ? 'Reopen this term' : 'End this term'}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (!session) return
                  if (!window.confirm(`Delete ${term.name} and every target and result in it? This cannot be undone.`)) return
                  void run(async () => {
                    await deleteTerm(session.token, term.id)
                    await reloadBoot()
                  })
                }}
              >
                Delete term
              </button>
            </div>
          </div>
          <RenameTerm
            key={`${term.id}:${term.name}`}
            name={term.name}
            onSave={(next) =>
              run(async () => {
                await updateTerm(session!.token, term.id, next, null)
                await reloadBoot()
                setMessage(`${term.name} is now called ${next}. Its dates and records are unchanged.`)
              })
            }
          />
          <p className="field-hint">
            {term.archived
              ? 'This term has ended. Its records are all kept and can still be changed.'
              : 'Ending a term marks it as ended and takes it off the home page. Nothing is deleted, and you can reopen it at any time.'}
          </p>
          <p className="field-hint">
            A week counts as passed from the day after its class date. Change a date, or cancel a week (e.g. a holiday) and then add its
            replacement date so the term still has 10 classes.
          </p>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Week</th>
                  <th>Class date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {view.payload.weeks.map((w) => (
                  <tr key={w.week_number}>
                    <td>
                      {w.week_number}
                      {w.replaces ? <div className="field-hint">Replaces week {w.replaces}</div> : null}
                    </td>
                    <td>
                      <input
                        key={w.class_date}
                        type="date"
                        defaultValue={w.class_date}
                        aria-label={`Week ${w.week_number} date`}
                        onBlur={(e) => {
                          if (e.target.value && e.target.value !== w.class_date && session) {
                            void run(async () => {
                              await updateWeek(session.token, term.id, w.week_number, e.target.value, null)
                              await reloadTerm()
                              setMessage(`Week ${w.week_number} moved to ${formatUKDate(e.target.value)}.`)
                            })
                          }
                        }}
                      />
                    </td>
                    <td>
                      <button
                        className={`btn btn-sm ${w.cancelled ? 'btn-danger' : 'btn-ghost'}`}
                        onClick={() =>
                          run(async () => {
                            if (!session) return
                            await updateWeek(session.token, term.id, w.week_number, null, !w.cancelled)
                            await reloadTerm()
                          })
                        }
                      >
                        {w.cancelled ? 'No class (undo)' : 'Cancel this week'}
                      </button>
                      {w.cancelled && !view.payload.weeks.some((x) => x.replaces === w.week_number) && (
                        <ReplacementDate
                          week={w.week_number}
                          onSave={(date) =>
                            run(async () => {
                              const n = await addReplacement(session!.token, term.id, w.week_number, date)
                              await reloadTerm()
                              setMessage(
                                n === w.week_number
                                  ? `Week ${n} will now be held on ${formatUKDate(date)}.`
                                  : `Week ${n} added on ${formatUKDate(date)} in place of week ${w.week_number}, with the same targets.`,
                              )
                            })
                          }
                        />
                      )}
                      {w.replaces ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            run(async () => {
                              await removeReplacement(session!.token, term.id, w.week_number)
                              await reloadTerm()
                              setMessage(`Week ${w.week_number} removed.`)
                            })
                          }
                        >
                          Remove this date
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {term && <TermStudents key={`students-${term.id}`} term={term} />}

      <NewTerm key={`new-${group.id}`} />

      <ClassDays group={group} />

      <Breaks />
    </AdminGuard>
  )
}

/** Point 59: only the name changes. */
function RenameTerm({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(name)
  const next = text.trim()
  return (
    <form
      className="formrow"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(next)
      }}
    >
      <div className="field">
        <label htmlFor="tm-rename">Term name</label>
        <input id="tm-rename" value={text} onChange={(e) => setText(e.target.value)} required />
      </div>
      <button type="submit" className="btn btn-secondary" disabled={!next || next === name}>
        Rename
      </button>
    </form>
  )
}

/** Point 60: the date a cancelled week will be held on instead. */
function ReplacementDate({ week, onSave }: { week: number; onSave: (date: string) => void }) {
  const [date, setDate] = useState('')
  return (
    <form
      className="flex gap-1 flex-wrap"
      style={{ marginTop: 6, alignItems: 'center' }}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(date)
      }}
    >
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={`Replacement date for week ${week}`} required />
      <button type="submit" className="btn btn-secondary btn-sm">
        Add replacement date
      </button>
    </form>
  )
}
