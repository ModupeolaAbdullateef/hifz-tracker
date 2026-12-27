import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AdminGuard from '../../../components/AdminGuard'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { formatUKDate, todayLondonISO } from '../../../lib/dates'
import { addClass, endClass, friendlySqlError, reopenClass } from '../../../hifdh/api'
import { useTerm } from '../../../hifdh/TermContext'
import type { Group } from '../../../hifdh/types'

/**
 * A13 / point 47 (30/11/2026): the admin ends a class when they choose.
 * From then on only the admin can open it, read-only, from here; nothing is
 * deleted and it can be reopened. New classes are added here too.
 */
export default function Archive() {
  const { session } = useAuth()
  const { groups, boot, selectGroup, reloadBoot } = useTerm()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newCode, setNewCode] = useState('')

  const open = groups.filter((g) => !g.ended_on)
  const ended = groups.filter((g) => g.ended_on)

  async function run(fn: () => Promise<void>) {
    setError(null)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-classes.sql'))
    }
  }

  const teachersOf = (g: Group) =>
    (boot?.teachers ?? []).filter((t) => (t.group_ids && t.group_ids.length ? t.group_ids : [t.group_id]).includes(g.id)).length
  const termsOf = (g: Group) => (boot?.terms ?? []).filter((t) => t.group_id === g.id).length

  function openClass(g: Group, to: string) {
    selectGroup(g.id)
    navigate(to)
  }

  return (
    <AdminGuard>
      {error && <ErrorBanner text={error} />}
      {message && <SuccessBanner text={message} />}

      <div className="card">
        <h2 className="mt-0">Open classes</h2>
        <p className="field-hint" style={{ marginTop: -4 }}>
          Ending a class closes it for its teachers and students straight away. Its records move to the Archive below, read-only, and
          nothing is deleted. A normal new term does not need this: create it on the Terms page.
        </p>
        {open.length === 0 ? (
          <p className="muted">No open classes.</p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Teachers</th>
                  <th>Terms</th>
                  <th>End class</th>
                </tr>
              </thead>
              <tbody>
                {open.map((g) => (
                  <EndRow
                    key={g.id}
                    group={g}
                    teachers={teachersOf(g)}
                    terms={termsOf(g)}
                    onEnd={(date) =>
                      run(async () => {
                        if (!session) return
                        await endClass(session.token, g.id, date)
                        await reloadBoot()
                        setMessage(`${g.name} ended on ${formatUKDate(date)}. It is now in the Archive.`)
                      })
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="mt-0">Archive</h2>
        {ended.length === 0 ? (
          <p className="muted">No ended classes yet.</p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Ended</th>
                  <th>Terms</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ended.map((g) => (
                  <tr key={g.id}>
                    <td>
                      <b>{g.name}</b>
                    </td>
                    <td>{formatUKDate(g.ended_on!)}</td>
                    <td>{termsOf(g)}</td>
                    <td>
                      <div className="flex gap-1 flex-wrap">
                        <button className="btn btn-sm" onClick={() => openClass(g, '/staff/overview')}>
                          View and print
                        </button>
                        <button className="btn btn-sm" onClick={() => openClass(g, '/staff/admin/export')}>
                          Export
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            if (!window.confirm(`Reopen ${g.name}? Its teachers and students will be able to open it again.`)) return
                            void run(async () => {
                              if (!session) return
                              await reopenClass(session.token, g.id)
                              await reloadBoot()
                              setMessage(`${g.name} is open again.`)
                            })
                          }}
                        >
                          Reopen
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="field-hint">
          Students from an ended class can join a new term with their ID and history: open that term on the Terms page and use
          “Add from previous terms”.
        </p>
      </div>

      <div className="card">
        <h2 className="mt-0">Add a class</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              if (!session) return
              const id = await addClass(session.token, newName, newCode.trim() || null)
              await reloadBoot()
              setMessage(`${newName.trim()} added. Next: create its first term (Terms) and tick it for its teachers (Teachers).`)
              setNewName('')
              setNewCode('')
              selectGroup(id)
            })
          }}
        >
          <div className="flex gap-3 flex-wrap">
            <div className="field" style={{ flex: 2, minWidth: 200 }}>
              <label htmlFor="cl-name">Class name</label>
              <input id="cl-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Sisters Tuesday" required />
            </div>
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label htmlFor="cl-code">Teacher code (optional)</label>
              <input id="cl-code" type="password" autoComplete="new-password" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
              <p className="field-hint">At least 6 characters. You can set it later on the Codes page.</p>
            </div>
          </div>
          <button type="submit" className="btn btn-primary">
            Add class
          </button>
        </form>
      </div>
    </AdminGuard>
  )
}

function EndRow({ group, teachers, terms, onEnd }: { group: Group; teachers: number; terms: number; onEnd: (date: string) => void }) {
  const [date, setDate] = useState(todayLondonISO())
  return (
    <tr>
      <td>
        <b>{group.name}</b>
      </td>
      <td>{teachers}</td>
      <td>{terms}</td>
      <td>
        <div className="flex gap-1 flex-wrap" style={{ alignItems: 'center' }}>
          <input type="date" value={date} aria-label={`End date for ${group.name}`} onChange={(e) => setDate(e.target.value)} />
          <button
            className="btn btn-danger btn-sm"
            disabled={!date}
            onClick={() => {
              if (!window.confirm(`End ${group.name} on ${formatUKDate(date)}? Its teachers and students will no longer be able to open it.`)) return
              onEnd(date)
            }}
          >
            End class
          </button>
        </div>
      </td>
    </tr>
  )
}
