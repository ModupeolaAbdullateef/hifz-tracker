import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AdminGuard from '../../../components/AdminGuard'
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import {
  exportStudentData,
  getAdminStudents,
  resetPin,
  setStudentStatus,
  undoAddStudent,
  DEC_SQL,
  friendlySqlError,
} from '../../../hifdh/api'
import { addToTerm } from '../../../hifdh/carryOver'
import { copyText, studentLink } from '../../../hifdh/components'
import { compareNames } from '../../../hifdh/rules'
import { useTerm } from '../../../hifdh/TermContext'
import type { AdminStudent } from '../../../hifdh/types'
import { Dialog, Icon } from '../../../ui'
import RemoveStudents, { type RemoveAction } from './RemoveStudents'
import StudentForm, { NewStudentCard, type CreatedStudent } from './StudentForm'

export default function Students() {
  const { session } = useAuth()
  const { group, term, today, reloadTerm } = useTerm()
  const [students, setStudents] = useState<AdminStudent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [editing, setEditing] = useState<AdminStudent | null>(null)
  const [showPin, setShowPin] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState('')
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [removing, setRemoving] = useState<{ action: RemoveAction; list: AdminStudent[] } | null>(null)
  const closeRemoving = useCallback(() => setRemoving(null), [])
  // Another class: nobody ticked there by mistake.
  useEffect(() => setTicked(new Set()), [group?.id])

  const load = useCallback(async () => {
    if (!session || !group) return
    setLoading(true)
    try {
      setStudents(await getAdminStudents(session.token, group.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load students.')
    } finally {
      setLoading(false)
    }
  }, [session, group])

  useEffect(() => {
    void load()
  }, [load])

  const sorted = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return [...students]
      .filter((s) => !q || s.display_name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q))
      .sort((a, b) => compareNames(a.display_name, b.display_name))
  }, [students, filter])

  // Only students you can see are ever acted on.
  const chosen = sorted.filter((s) => ticked.has(s.id))

  if (!group) return <EmptyState text="No group selected." />

  async function run(fn: () => Promise<void>) {
    setError(null)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  async function enrol(s: AdminStudent) {
    if (!session || !term || !group) return
    await run(async () => {
      await addToTerm(session.token, term, [s], today)
      setMessage(
        s.term_ids.length
          ? `${s.display_name} added to ${term.name}, with their pages, juz, lines and revision plan.`
          : `${s.display_name} added to ${term.name} with the standard lines.`,
      )
      await Promise.all([load(), reloadTerm()])
    })
  }

  return (
    <AdminGuard>
      {error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}
      <div className="card">
        <div className="flex-between flex-wrap gap-2">
          <h2 className="mt-0">{group.name} students</h2>
          <div className="flex gap-2 flex-wrap">
            <input aria-label="Find a student" placeholder="Find…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 200 }} />
            <Link to="/staff/admin/add-student" className="btn btn-primary btn-sm">
              <Icon name="plus" /> Add a Student
            </Link>
          </div>
        </div>
        {chosen.length > 0 && (
          <div className="bulk-bar" role="group" aria-label="Selected students">
            <b>{chosen.length} selected</b>
            <button type="button" className="btn btn-sm" onClick={() => setRemoving({ action: 'left', list: chosen })}>
              Mark left
            </button>
            {term && (
              <button type="button" className="btn btn-sm" onClick={() => setRemoving({ action: 'term', list: chosen })}>
                Remove from term
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => setRemoving({ action: 'delete', list: chosen })}>
              Delete
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTicked(new Set())}>
              Clear
            </button>
          </div>
        )}
        {loading ? (
          <LoadingState />
        ) : sorted.length === 0 ? (
          <EmptyState text="No students yet." />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      checked={sorted.every((s) => ticked.has(s.id))}
                      onChange={(e) => setTicked(e.target.checked ? new Set(sorted.map((s) => s.id)) : new Set())}
                    />
                  </th>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((s) => {
                  const inTerm = term ? s.term_ids.includes(term.id) : false
                  return (
                    <tr key={s.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${s.display_name}`}
                          checked={ticked.has(s.id)}
                          onChange={() =>
                            setTicked((prev) => {
                              const next = new Set(prev)
                              if (!next.delete(s.id)) next.add(s.id)
                              return next
                            })
                          }
                        />
                      </td>
                      <td>{s.code}</td>
                      <td>
                        {inTerm ? <Link to={`/staff/student/${s.id}`}>{s.display_name}</Link> : s.display_name}
                        {term && !inTerm && <div className="field-hint">Not in {term.name}</div>}
                      </td>
                      <td>
                        <span className={`chip ${s.status === 'left' ? 'chip--left' : ''}`}>{s.status}</span>
                      </td>
                      <td>
                        <div className="flex gap-1 flex-wrap">
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => run(async () => {
                              await copyText(studentLink(s.link_token))
                              setMessage(`Link for ${s.display_name} copied.`)
                            })}
                          >
                            Copy link
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setShowPin((prev) => {
                                const n = new Set(prev)
                                if (n.has(s.id)) n.delete(s.id)
                                else n.add(s.id)
                                return n
                              })
                            }
                          >
                            {showPin.has(s.id) ? `PIN ${s.pin}` : 'Show PIN'}
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="flex gap-1 flex-wrap">
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() => setEditing(s)}
                          >
                            Edit / rename
                          </button>
                          {s.status === 'active' ? (
                            <button className="btn btn-ghost btn-sm" onClick={() => setRemoving({ action: 'left', list: [s] })}>
                              Mark left
                            </button>
                          ) : (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                run(async () => {
                                  await setStudentStatus(session!.token, s.id, 'active')
                                  await Promise.all([load(), reloadTerm()])
                                })
                              }
                            >
                              Make active
                            </button>
                          )}
                          {s.status === 'left' && (
                            <button
                              className="btn btn-ghost btn-sm"
                              title="After the term ends: hides them everywhere"
                              onClick={() =>
                                run(async () => {
                                  await setStudentStatus(session!.token, s.id, 'archived')
                                  await Promise.all([load(), reloadTerm()])
                                })
                              }
                            >
                              Archive
                            </button>
                          )}
                          {term && !inTerm && s.status !== 'archived' && (
                            <button className="btn btn-ghost btn-sm" onClick={() => enrol(s)}>
                              Add to {term.name}
                            </button>
                          )}
                          {term && inTerm && (
                            <button className="btn btn-ghost btn-sm" onClick={() => setRemoving({ action: 'term', list: [s] })}>
                              Remove from term
                            </button>
                          )}
                          <button
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              run(async () => {
                                const pin = await resetPin(session!.token, s.id)
                                setShowPin((prev) => new Set(prev).add(s.id))
                                setMessage(`New PIN for ${s.display_name}: ${pin}. Their link is unchanged.`)
                                await load()
                              })
                            }
                          >
                            New PIN
                          </button>
                          <button
                            className="btn btn-ghost btn-sm"
                            title="UK GDPR: download everything held about this student"
                            onClick={() =>
                              run(async () => {
                                const data = await exportStudentData(session!.token, s.id)
                                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
                                const a = document.createElement('a')
                                a.href = URL.createObjectURL(blob)
                                a.download = `${s.code}-${s.display_name.replace(/\W+/g, '-')}-data.json`
                                a.click()
                                URL.revokeObjectURL(a.href)
                              })
                            }
                          >
                            Export data
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => setRemoving({ action: 'delete', list: [s] })}>
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {removing && (
        <RemoveStudents
          action={removing.action}
          list={removing.list}
          term={term}
          onClose={closeRemoving}
          onDone={(m) => {
            setRemoving(null)
            setTicked(new Set())
            setError(null)
            setMessage(m)
            void load()
            void reloadTerm()
          }}
        />
      )}
      {editing && (
        <Dialog title={`Edit ${editing.display_name}`} onClose={() => setEditing(null)} wide>
          <StudentForm
            key={editing.id}
            student={editing}
            students={students}
            onCancel={() => setEditing(null)}
            onDone={({ message: m }) => {
              setEditing(null)
              setMessage(m)
              void load()
            }}
          />
        </Dialog>
      )}
    </AdminGuard>
  )
}

/** A3: "Add a Student" (its own menu button). */
export function AddStudent() {
  const { session } = useAuth()
  const { group, term, reloadTerm } = useTerm()
  const navigate = useNavigate()
  // Back to the page they came from (Students or Terms).
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/staff/admin/students'))
  const [error, setError] = useState<string | null>(null)
  const [students, setStudents] = useState<AdminStudent[]>([])
  const [created, setCreated] = useState<CreatedStudent | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [formKey, setFormKey] = useState(0)

  const load = useCallback(async () => {
    if (!session || !group) return
    try {
      setStudents(await getAdminStudents(session.token, group.id))
    } catch {
      setStudents([])
    }
  }, [session, group])

  useEffect(() => {
    void load()
  }, [load])

  if (!group) return <EmptyState text="No group selected." />
  return (
    <AdminGuard>
      <div className="card">
        <div className="flex-between flex-wrap gap-2">
          <h2 className="mt-0">Add a new student to {group.name}{term ? ` · ${term.name}` : ''}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={goBack}>
            ← Back
          </button>
        </div>
        <StudentForm
          key={formKey}
          students={students}
          onCancel={goBack}
          onDone={({ created: c, message: m }) => {
            setCreated(c ?? null)
            setError(null)
            setMessage(m)
            setFormKey((k) => k + 1)
            void load()
          }}
        />
        {error && <ErrorBanner text={error} />}
        {message && !created && <SuccessBanner text={message} />}
        {created && (
          <NewStudentCard
            {...created}
            onUndo={async () => {
              setError(null)
              try {
                await undoAddStudent(session!.token, created.id)
                setMessage(`${created.name} was not added after all.`)
                setCreated(null)
                await Promise.all([load(), reloadTerm()])
              } catch (e) {
                setError(friendlySqlError(e, DEC_SQL))
              }
            }}
            onClose={() => {
              setCreated(null)
              setMessage(null)
            }}
          />
        )}
      </div>
    </AdminGuard>
  )
}
