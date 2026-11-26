import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBanner } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { login as apiLogin, loginStart, type LoginStart } from '../../hifdh/api'
import { BrandTile } from '../../ui'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const returnTo = (useLocation().state as { from?: string } | null)?.from ?? '/staff'
  const [code, setCode] = useState('')
  const [start, setStart] = useState<LoginStart | null>(null)
  const [teacherId, setTeacherId] = useState('')
  const [name, setName] = useState('')
  const [initials, setInitials] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleCode(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await loginStart(code.trim())
      setStart(res)
      if (res.teachers.length === 1) setTeacherId(res.teachers[0].id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That code did not work.')
    } finally {
      setBusy(false)
    }
  }

  async function handleName(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await apiLogin(code.trim(), teacherId || null, teacherId ? null : name, teacherId ? null : initials)
      login(res)
      navigate(returnTo)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log in.')
    } finally {
      setBusy(false)
    }
  }

  const canType = start && (start.role === 'admin' || start.teachers.length === 0)

  return (
    <div className="signin">
      <div className="box">
        <Link to="/" className="head">
          <BrandTile size={56} />
          <div>
            <h1>Hifdh Portal</h1>
            <div className="sub">Staff login · Brothers, Sisters and admin</div>
          </div>
        </Link>
        {!start ? (
          <form onSubmit={handleCode}>
            <h2 className="step-h">Enter your code</h2>
            <div className="field">
              <label htmlFor="code">Code</label>
              <input
                id="code"
                type="password"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                autoComplete="current-password"
                autoFocus
              />
              <p className="field-hint">The Brothers or Sisters teacher code, or the admin code.</p>
            </div>
            {error && <ErrorBanner text={error} />}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? 'Checking…' : 'Next'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleName}>
            <h2 className="step-h">
              {start.role === 'admin' ? 'Admin login.' : `${start.group_name} teachers.`} Who are you?
            </h2>
            {start.teachers.length > 0 && (
              <div className="who-cards" role="group" aria-label="Your name">
                {start.teachers.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="who-card"
                    aria-pressed={teacherId === t.id}
                    onClick={() => setTeacherId(teacherId === t.id ? '' : t.id)}
                  >
                    <b>{t.name}</b>
                    <span>
                      {t.initials}
                      {start.role === 'admin' ? ` · ${t.group_name}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {canType && !teacherId && (
              <>
                {start.teachers.length > 0 && <p className="field-hint">Not listed? Type your name and initials.</p>}
                <div className="formrow" style={{ marginBottom: '1rem' }}>
                  <div className="field" style={{ flex: 2 }}>
                    <label htmlFor="name">Your name</label>
                    <input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <label htmlFor="initials">Initials</label>
                    <input
                      id="initials"
                      value={initials}
                      onChange={(e) => setInitials(e.target.value.toUpperCase())}
                      required
                      maxLength={4}
                      placeholder="MMA"
                    />
                  </div>
                </div>
              </>
            )}
            {error && <ErrorBanner text={error} />}
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={busy || (!canType && !teacherId)}>
                {busy ? 'Logging in…' : 'Log in'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setStart(null)
                  setTeacherId('')
                  setError(null)
                }}
              >
                Back
              </button>
            </div>
          </form>
        )}
        <p className="foot">
          Your initials go on every result you record. You stay logged in on this device for 12 hours. Students: open the personal
          link your teacher sent you instead.
        </p>
      </div>
    </div>
  )
}
