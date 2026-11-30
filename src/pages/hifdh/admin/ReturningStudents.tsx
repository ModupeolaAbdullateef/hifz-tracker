import { useState } from 'react'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { bringBackStudents, friendlySqlError, getReturningCandidates, getStudentHistory } from '../../../hifdh/api'
import { buildTermView } from '../../../hifdh/model'
import { compareNames } from '../../../hifdh/rules'
import { useTerm } from '../../../hifdh/TermContext'
import type { ReturningCandidate, Term } from '../../../hifdh/types'

/**
 * Point 48 (30/11/2026): bring past students into a term. They keep their
 * original ID, so every earlier term stays on their record. Their current
 * juz, total pages memorised (as "pages before term") and revision plan come
 * with them; weekly results are not copied.
 */
export default function ReturningStudents({ term }: { term: Term }) {
  const { session } = useAuth()
  const { today, reloadTerm, reloadBoot } = useTerm()
  const [list, setList] = useState<ReturningCandidate[] | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  async function load() {
    if (!session) return
    setError(null)
    try {
      const rows = await getReturningCandidates(session.token, term.id)
      setList([...rows].sort((a, b) => a.group_name.localeCompare(b.group_name) || compareNames(a.display_name, b.display_name)))
      setTicked(new Set())
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-classes.sql'))
    }
  }

  async function bring() {
    if (!session || ticked.size === 0) return
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      // Work out where each student left off from their last term.
      const items = []
      for (const id of ticked) {
        const history = await getStudentHistory(session.token, id)
        const last = history.find((p) => p.term.id !== term.id)
        let pages = 0
        let juz: number | null = null
        if (last) {
          const sv = buildTermView(last, today).students[0]
          if (sv) {
            pages = sv.totals.totalMemorised
            for (const w of last.weeks) juz = sv.juz.get(w.week_number) ?? juz
          }
        }
        items.push({ student_id: id, pages_before: pages, juz })
      }
      const n = await bringBackStudents(session.token, term.id, items)
      setMessage(`${n} student${n === 1 ? '' : 's'} brought into ${term.name}, with their ID and history.`)
      await reloadBoot()
      await reloadTerm()
      await load()
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-classes.sql'))
    } finally {
      setBusy(false)
    }
  }

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="card">
      <h2 className="mt-0">Returning students · {term.name}</h2>
      <p className="field-hint" style={{ marginTop: -4 }}>
        Bring back students from an ended class (the Archive) or students marked left. They keep their original ID and history, with
        their current juz, total pages memorised and revision plan. Weekly results are not copied. Never add a returning student as a
        new student.
      </p>
      {list === null ? (
        <button type="button" className="btn btn-sm" onClick={() => void load()}>
          Show past students
        </button>
      ) : list.length === 0 ? (
        <p className="muted">No past students to bring back.</p>
      ) : (
        <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th aria-label="Bring back" />
                  <th>Student</th>
                  <th>ID</th>
                  <th>From</th>
                  <th>Last term</th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={ticked.has(c.id)}
                        onChange={() => toggle(c.id)}
                        aria-label={`Bring back ${c.display_name}`}
                      />
                    </td>
                    <td>{c.display_name}</td>
                    <td>{c.code}</td>
                    <td>
                      {c.group_name}
                      {c.group_ended ? ' (ended)' : c.status === 'left' ? ' · left' : c.status === 'archived' ? ' · archived' : ''}
                    </td>
                    <td>{c.last_term ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-primary" disabled={busy || ticked.size === 0} onClick={() => void bring()}>
              {busy ? 'Bringing in…' : `Bring ${ticked.size || ''} into ${term.name}`.replace('  ', ' ')}
            </button>
          </div>
        </>
      )}
      {error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}
    </div>
  )
}
