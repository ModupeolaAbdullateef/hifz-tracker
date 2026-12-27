import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBanner, LoadingState, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { friendlySqlError, getAdminStudents, getReturningCandidates } from '../../../hifdh/api'
import { addToTerm } from '../../../hifdh/carryOver'
import { compareNames } from '../../../hifdh/rules'
import { useTerm } from '../../../hifdh/TermContext'
import type { AdminStudent, Term } from '../../../hifdh/types'
import { Icon } from '../../../ui'
import RemoveStudents from './RemoveStudents'

interface Candidate {
  id: string
  code: string
  display_name: string
  status: 'active' | 'left' | 'archived'
  from: string
  last_term: string | null
}

/**
 * Who is in the term, and adding more: a new student, or anyone from before.
 * Point 48: a past student keeps their original ID, so every earlier term
 * stays on their record. Weekly results are not copied.
 */
export default function TermStudents({ term }: { term: Term }) {
  const { session } = useAuth()
  const { group, terms, view, today, reloadTerm, reloadBoot } = useTerm()
  const [all, setAll] = useState<AdminStudent[]>([])
  const [list, setList] = useState<Candidate[] | null>(null)
  const [open, setOpen] = useState(false)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [removing, setRemoving] = useState<AdminStudent | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const groupId = group?.id
  const load = useCallback(async () => {
    if (!session || !groupId) return
    try {
      const [mine, past] = await Promise.all([getAdminStudents(session.token, groupId), getReturningCandidates(session.token, term.id)])
      const active: Candidate[] = mine
        .filter((s) => s.status === 'active' && !s.term_ids.includes(term.id))
        .map((s) => ({ ...s, from: 'Active', last_term: terms.find((t) => s.term_ids.includes(t.id))?.name ?? null }))
      const others: Candidate[] = past.map((c) => ({
        ...c,
        from: c.group_ended ? `${c.group_name} (ended)` : c.status === 'archived' ? 'Archived' : 'Left',
      }))
      const seen = new Set(active.map((s) => s.id))
      const byName = (a: Candidate, b: Candidate) => compareNames(a.display_name, b.display_name)
      setAll(mine)
      setList([...active.sort(byName), ...others.filter((c) => !seen.has(c.id)).sort((a, b) => a.from.localeCompare(b.from) || byName(a, b))])
      setTicked(new Set())
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-classes.sql'))
    }
  }, [session, groupId, term.id, terms])

  useEffect(() => {
    void load()
  }, [load])

  async function add() {
    if (!session || !list || ticked.size === 0) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const n = await addToTerm(session.token, term, list.filter((c) => ticked.has(c.id)), today)
      setMessage(`${n} student${n === 1 ? '' : 's'} added to ${term.name}, with their ID, pages, juz, lines and revision plan.`)
      setOpen(false)
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-classes.sql'))
    } finally {
      await Promise.all([reloadBoot(), reloadTerm(), load()])
      setBusy(false)
    }
  }

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const inTerm = view?.payload.term.id === term.id ? [...view.students].sort((a, b) => compareNames(a.student.display_name, b.student.display_name)) : null

  return (
    <div className="card">
      <div className="flex-between flex-wrap gap-2">
        <h2 className="mt-0">
          Students in {term.name}
          {inTerm ? ` (${inTerm.length})` : ''}
        </h2>
        <div className="flex gap-2 flex-wrap">
          <Link to="/staff/admin/add-student" className="btn btn-primary btn-sm">
            <Icon name="plus" /> Add a new student
          </Link>
          <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            Add from previous terms
          </button>
        </div>
      </div>
      {error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}

      {open && (
        <fieldset className="pick-list">
          <legend>Add from previous terms</legend>
          <p className="field-hint mt-0">
            Everyone who is not in {term.name}: active students, students who left, and students of ended classes. They keep their ID
            and history, and bring their lines, current juz, revision plan and total pages so far. Weekly results are not copied. Add
            them once their last term is filled in, so the total is complete.
          </p>
          {!list ? (
            !error && <LoadingState />
          ) : list.length === 0 ? (
            <p className="muted">Everyone is already in {term.name}.</p>
          ) : (
            <>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th aria-label="Add" />
                      <th>Student</th>
                      <th>ID</th>
                      <th>Status</th>
                      <th>Last term</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <input type="checkbox" checked={ticked.has(c.id)} onChange={() => toggle(c.id)} aria-label={`Add ${c.display_name}`} />
                        </td>
                        <td>{c.display_name}</td>
                        <td>{c.code}</td>
                        <td>{c.from}</td>
                        <td>{c.last_term ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || ticked.size === 0} onClick={() => void add()}>
                {busy ? 'Adding…' : ticked.size ? `Add ${ticked.size} to ${term.name}` : `Add to ${term.name}`}
              </button>
            </>
          )}
        </fieldset>
      )}

      {!inTerm ? (
        <LoadingState />
      ) : inTerm.length === 0 ? (
        <p className="muted">No students in this term yet.</p>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>ID</th>
                <th>Total pages</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {inTerm.map(({ student: s, totals }) => {
                const full = all.find((x) => x.id === s.id)
                return (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/staff/student/${s.id}`}>{s.display_name}</Link>
                      {s.status === 'left' && <span className="chip chip--left"> left</span>}
                    </td>
                    <td>{s.code}</td>
                    <td>{totals.totalMemorised}</td>
                    <td>
                      {full && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(full)}>
                          Remove from term
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {removing && (
        <RemoveStudents
          action="term"
          list={[removing]}
          term={term}
          onClose={() => setRemoving(null)}
          onDone={(m) => {
            setRemoving(null)
            setError(null)
            setMessage(m)
            void load()
            void reloadTerm()
          }}
        />
      )}
    </div>
  )
}
