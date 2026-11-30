import { useEffect, useRef, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { friendlySqlError, revealCodes, setAdminCode, setGroupCode, type RevealedCodes } from '../../../hifdh/api'

/** The codes hide again after this long, and whenever the admin leaves the page. */
const LOCK_AFTER_MS = 5 * 60 * 1000

interface Row {
  key: string
  label: string
  groupId: number | null
  code: string | null
  hasCode: boolean
}

/**
 * Login codes (stakeholder, 30/11/2026): even when logged in, the admin types
 * the admin code again to see the codes in use, and can change any of them.
 */
export default function Codes() {
  const { session } = useAuth()
  const [codes, setCodes] = useState<RevealedCodes | null>(null)
  const adminCode = useRef<string>('')
  const [entry, setEntry] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  function lock() {
    adminCode.current = ''
    setCodes(null)
    setEditing(null)
    setMessage(null)
  }

  // Lock again after a few minutes, and forget the code when the page closes.
  useEffect(() => {
    if (!codes) return
    const t = window.setTimeout(lock, LOCK_AFTER_MS)
    return () => window.clearTimeout(t)
  }, [codes])
  useEffect(() => () => void (adminCode.current = ''), [])

  async function unlock(code: string) {
    if (!session) return
    setBusy(true)
    setError(null)
    try {
      const result = await revealCodes(session.token, code.trim())
      adminCode.current = code.trim()
      setCodes(result)
      setEntry('')
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-codes.sql'))
    } finally {
      setBusy(false)
    }
  }

  async function save(row: Row, newCode: string) {
    if (!session) return
    setError(null)
    setMessage(null)
    try {
      if (row.groupId === null) await setAdminCode(session.token, newCode)
      else await setGroupCode(session.token, row.groupId, newCode)
      if (row.groupId === null) adminCode.current = newCode
      setCodes(await revealCodes(session.token, adminCode.current))
      setEditing(null)
      setMessage(`Saved. The ${row.label.toLowerCase()} code is now ${newCode}. Tell the people who use it straight away.`)
    } catch (e) {
      setError(friendlySqlError(e, 'hifdh-codes.sql'))
    }
  }

  const rows: Row[] = codes
    ? [
        ...codes.groups.map((g) => ({
          key: `g${g.group_id}`,
          label: `${g.name} teachers${g.ended_on ? ' (archived)' : ''}`,
          groupId: g.group_id,
          code: g.code,
          hasCode: g.has_code,
        })),
        { key: 'admin', label: 'Admin', groupId: null, code: codes.admin, hasCode: true },
      ]
    : []

  return (
    <AdminGuard>
      <div className="card">
        <h2 className="mt-0">Login codes</h2>
        <p className="muted">
          Each class has its own teacher code. After entering it, teachers pick their name, so their initials go on every result. The
          admin code opens everything.
        </p>

        {!codes ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void unlock(entry)
            }}
          >
            <p>To see the codes, enter the admin code again.</p>
            <div className="field" style={{ maxWidth: 320 }}>
              <label htmlFor="codes-admin">Admin code</label>
              <input
                id="codes-admin"
                type="password"
                autoComplete="current-password"
                value={entry}
                onChange={(e) => setEntry(e.target.value)}
                autoFocus
                required
              />
            </div>
            {error && <ErrorBanner text={error} />}
            <button type="submit" className="btn btn-primary" disabled={busy || !entry.trim()}>
              {busy ? 'Checking…' : 'Show codes'}
            </button>
          </form>
        ) : (
          <>
            <div className="warning-box">
              <strong>Please be careful here.</strong> Changing a code locks out everyone who uses it until they're told the new one. The
              codes hide again after 5 minutes or when you leave this page.
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code for</th>
                    <th>Code</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <CodeRow
                      key={r.key}
                      row={r}
                      editing={editing === r.key}
                      onEdit={() => {
                        setEditing(r.key)
                        setError(null)
                        setMessage(null)
                      }}
                      onCancel={() => setEditing(null)}
                      onSave={(c) => save(r, c)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="field-hint">
              “Not recorded yet” means the code was set before codes could be shown. It appears here the next time someone logs in with
              it, or you can set a new one.
            </p>
            {error && <ErrorBanner text={error} />}
            {message && <SuccessBanner text={message} />}
            <button type="button" className="btn btn-ghost btn-sm" onClick={lock}>
              Hide codes
            </button>
          </>
        )}
      </div>
    </AdminGuard>
  )
}

function CodeRow({
  row,
  editing,
  onEdit,
  onCancel,
  onSave,
}: {
  row: Row
  editing: boolean
  onEdit: () => void
  onCancel: () => void
  onSave: (code: string) => Promise<void>
}) {
  const [value, setValue] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    setValue('')
    setConfirming(false)
    setProblem(null)
  }, [editing])

  const shown = !row.hasCode ? (
    <span className="muted">No code set</span>
  ) : row.code ? (
    <code style={{ fontSize: '1.05em', userSelect: 'all' }}>{row.code}</code>
  ) : (
    <span className="muted">Not recorded yet</span>
  )

  return (
    <tr>
      <td>
        <b>{row.label}</b>
      </td>
      <td>
        {!editing ? (
          shown
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (value.trim().length < 6) {
                setProblem('Codes must be at least 6 characters.')
                return
              }
              setProblem(null)
              setConfirming(true)
            }}
          >
            <div className="flex gap-1 flex-wrap" style={{ alignItems: 'center' }}>
              <input
                aria-label={`New ${row.label} code`}
                value={value}
                autoComplete="off"
                disabled={confirming}
                onChange={(e) => setValue(e.target.value)}
                autoFocus
              />
              {!confirming && (
                <>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Change…
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
                    Cancel
                  </button>
                </>
              )}
            </div>
            {problem && <p className="field-hint" style={{ color: 'var(--danger, #b42318)' }}>{problem}</p>}
            {confirming && (
              <div className="warning-box" style={{ marginTop: 8 }}>
                <p className="mt-0">
                  Change the {row.label.toLowerCase()} code to <strong>{value.trim()}</strong>? Have you written it down?
                </p>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => void onSave(value.trim())}>
                    Yes, change it
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirming(false)}>
                    Go back
                  </button>
                </div>
              </div>
            )}
          </form>
        )}
      </td>
      <td>
        {!editing && (
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            Change
          </button>
        )}
      </td>
    </tr>
  )
}
