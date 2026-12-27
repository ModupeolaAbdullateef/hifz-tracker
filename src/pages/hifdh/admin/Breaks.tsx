import { useCallback, useEffect, useState } from 'react'
import { ErrorBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { formatUKDate } from '../../../lib/dates'
import { DEC_SQL, deleteBreak, friendlySqlError, getBreaks, saveBreak } from '../../../hifdh/api'
import type { Break } from '../../../hifdh/types'

/** Point 61: breaks such as Ramadan, shown with the term dates on the home page. */
export default function Breaks() {
  const { session } = useAuth()
  const [list, setList] = useState<Break[]>([])
  const [editing, setEditing] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!session) return
    try {
      setList(await getBreaks(session.token))
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }, [session])
  useEffect(() => void load(), [load])

  function fill(b: Break | null) {
    setEditing(b?.id ?? null)
    setName(b?.name ?? '')
    setStart(b?.start_date ?? '')
    setEnd(b?.end_date ?? '')
  }

  async function run(fn: () => Promise<void>) {
    setError(null)
    try {
      await fn()
      fill(null)
      await load()
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }

  return (
    <div className="card">
      <h2 className="mt-0">Breaks (all classes)</h2>
      <p className="field-hint">
        The home page lists current and coming terms from this page by itself, with these breaks. A break is for information only: to
        cancel a class, use “Cancel this week” above.
      </p>
      {list.length > 0 && (
        <ul className="plain-list">
          {list.map((b) => (
            <li key={b.id}>
              <span>
                <b>{b.name}</b> · {formatUKDate(b.start_date)} to {formatUKDate(b.end_date)}
              </span>
              <span className="flex gap-1">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => fill(b)}>
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => window.confirm(`Remove the break “${b.name}”?`) && void run(() => deleteBreak(session!.token, b.id))}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form
        className="formrow"
        onSubmit={(e) => {
          e.preventDefault()
          void run(() => saveBreak(session!.token, editing, name, start, end))
        }}
      >
        <div className="field" style={{ flex: '1 1 160px' }}>
          <label htmlFor="br-name">Break</label>
          <input id="br-name" value={name} placeholder="e.g. Ramadan" onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="br-start">First day</label>
          <input id="br-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="br-end">Last day</label>
          <input id="br-end" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} required />
        </div>
        <button type="submit" className="btn btn-primary">
          {editing ? 'Save' : 'Add break'}
        </button>
        {editing !== null && (
          <button type="button" className="btn btn-ghost" onClick={() => fill(null)}>
            Cancel
          </button>
        )}
      </form>
      {error && <ErrorBanner text={error} />}
    </div>
  )
}
