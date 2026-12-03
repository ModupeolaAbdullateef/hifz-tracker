import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import PublicLayout from '../../components/PublicLayout'
import { ErrorBanner } from '../../components/LoadingAndEmpty'
import { friendlySqlError, studentLogin } from '../../hifdh/api'
import { lastStudentLink, rememberStudent } from '../../hifdh/studentSession'
import { PageHead, Panel } from '../../ui'

/** S1: Student login with student ID or name plus PIN. No personal link needed. */
export default function MyRecord() {
  const navigate = useNavigate()
  const location = useLocation()
  // Arriving from "Student login" on the PIN screen: show the form, don't bounce back (post-live feedback 11).
  const choose = !!(location.state as { choose?: boolean } | null)?.choose
  const [who, setWho] = useState('')
  const [pin, setPin] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Remembered on this phone: go straight to the record.
  useEffect(() => {
    if (choose) return
    const link = lastStudentLink()
    if (link) navigate(`/s/${link}`, { replace: true })
  }, [navigate, choose])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { link } = await studentLogin(who.trim(), pin.trim())
      if (remember) rememberStudent(link, pin.trim())
      navigate(`/s/${link}`, { state: { pin: pin.trim(), remember } })
    } catch (err) {
      setError(friendlySqlError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PublicLayout narrow>
      <PageHead eyebrow="Students" title="Student login" sub="Your own Weekly Record, progress and reminders." />
      <Panel>
        <form onSubmit={submit} className="student-login">
          <div className="field">
            <label htmlFor="sl-who">Student ID or name</label>
            <input
              id="sl-who"
              value={who}
              autoComplete="username"
              autoCapitalize="words"
              placeholder="e.g. B06 or your full name"
              onChange={(e) => setWho(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="sl-pin">4-digit PIN</label>
            <input
              id="sl-pin"
              className="pin-input"
              inputMode="numeric"
              autoComplete="current-password"
              pattern="[0-9]*"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              required
            />
          </div>
          <label className="tick-box" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            <span>Remember on this phone</span>
          </label>
          {error && <ErrorBanner text={error} />}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !who.trim() || pin.length < 4}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
      </Panel>
      <div className="infobox">
        Lost your PIN? Ask your teacher. Your personal link from your teacher still works too. Only you can see your own record.
      </div>
    </PublicLayout>
  )
}
