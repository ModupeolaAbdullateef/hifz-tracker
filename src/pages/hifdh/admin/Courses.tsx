import { useCallback, useEffect, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { DEC_SQL, deleteCourse, friendlySqlError, getCourses, saveCourse } from '../../../hifdh/api'
import type { Course } from '../../../hifdh/types'
import { Dialog, Icon } from '../../../ui'

export const COURSE_STATUS: Record<Course['status'], string> = { running: 'Running now', soon: 'Coming soon', finished: 'Finished' }

type Draft = Omit<Course, 'id'> & { id: number | null }
const NEW: Draft = { id: null, name: '', summary: '', schedule: '', status: 'running', shown: true }

/** Point 62: the other courses on the home page (Friday recital, Ijazah, Tajweed and so on). */
export default function Courses() {
  const { session } = useAuth()
  const [list, setList] = useState<Course[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const close = useCallback(() => setDraft(null), [])

  const load = useCallback(async () => {
    if (!session) return
    try {
      setList(await getCourses(session.token))
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }, [session])
  useEffect(() => void load(), [load])

  async function run(fn: () => Promise<void>, done: string) {
    setError(null)
    setMessage(null)
    try {
      await fn()
      setDraft(null)
      setMessage(done)
      await load()
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }

  return (
    <AdminGuard>
      {!draft && error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}
      <div className="card">
        <div className="flex-between flex-wrap gap-2">
          <h2 className="mt-0">Other courses</h2>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setDraft(NEW)}>
            <Icon name="plus" /> Add a course
          </button>
        </div>
        <p className="field-hint">Only courses marked “On the home page” can be seen by the public. Fill in the details before showing one.</p>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Course</th>
                <th>Days and time</th>
                <th>Status</th>
                <th>Home page</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{c.schedule || '—'}</td>
                  <td>{COURSE_STATUS[c.status]}</td>
                  <td>{c.shown ? <span className="pill pill-good">On the home page</span> : <span className="muted">Hidden</span>}</td>
                  <td>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(c)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {draft && (
        <Dialog title={draft.id ? `Edit ${draft.name}` : 'Add a course'} onClose={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => saveCourse(session!.token, draft), `${draft.name} saved.`)
            }}
          >
            <div className="field">
              <label htmlFor="co-name">Name</label>
              <input id="co-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            </div>
            <div className="field">
              <label htmlFor="co-summary">About the course</label>
              <textarea id="co-summary" value={draft.summary ?? ''} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="co-days">Days and time</label>
              <input id="co-days" value={draft.schedule ?? ''} onChange={(e) => setDraft({ ...draft, schedule: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="co-status">Status</label>
              <select id="co-status" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as Course['status'] })}>
                {Object.entries(COURSE_STATUS).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <label className="tick-box">
              <input type="checkbox" checked={draft.shown} onChange={(e) => setDraft({ ...draft, shown: e.target.checked })} />
              <span>Show on the home page</span>
            </label>
            {error && <ErrorBanner text={error} />}
            <div className="flex gap-2" style={{ marginTop: 12 }}>
              <button type="submit" className="btn btn-primary">
                Save
              </button>
              {draft.id !== null && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    const { id, name } = draft
                    if (id !== null && window.confirm(`Delete ${name} from the list of courses? To take it off the home page only, untick “Show on the home page”.`))
                      void run(() => deleteCourse(session!.token, id), `${name} deleted.`)
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          </form>
        </Dialog>
      )}
    </AdminGuard>
  )
}
