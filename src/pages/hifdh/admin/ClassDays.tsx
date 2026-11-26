import { useEffect, useState } from 'react'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { getPublicGroups, setGroupSchedule } from '../../../hifdh/api'
import type { Group } from '../../../hifdh/types'

/** A11: class days and time for a group, shown on the public home page. */
export default function ClassDays({ group }: { group: Group }) {
  const { session } = useAuth()
  const [days, setDays] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    setMsg(null)
    getPublicGroups()
      .then((all) => {
        const g = all.find((x) => x.id === group.id)
        setDays(g?.class_days ?? '')
        setTime(g?.class_time ?? '')
      })
      .catch(() => undefined)
  }, [group.id])

  return (
    <div className="card">
      <h2 className="mt-0">{group.name} class days</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (!session) return
          setError(null)
          setMsg(null)
          try {
            await setGroupSchedule(session.token, group.id, days, time)
            setMsg('Saved. The home page now shows these days.')
          } catch (err) {
            const m = err instanceof Error ? err.message : 'Could not save.'
            setError(/hf_set_group_schedule/.test(m) ? 'Run supabase/hifdh-class-days.sql in Supabase first.' : m)
          }
        }}
      >
        <div className="formrow">
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="cd-days">Days</label>
            <input id="cd-days" value={days} onChange={(e) => setDays(e.target.value)} placeholder="e.g. Tuesdays and Thursdays" />
          </div>
          <div className="field" style={{ flex: '1 1 200px' }}>
            <label htmlFor="cd-time">Time and place</label>
            <input id="cd-time" value={time} onChange={(e) => setTime(e.target.value)} placeholder="e.g. 7pm to 8.30pm, online" />
          </div>
          <button type="submit" className="btn btn-primary">
            Save
          </button>
        </div>
        <p className="field-hint" style={{ marginTop: 8 }}>
          Shown on the public home page. Leave blank to show “Days confirmed when you register”.
        </p>
      </form>
      {error && <div style={{ marginTop: 8 }}><ErrorBanner text={error} /></div>}
      {msg && <div style={{ marginTop: 8 }}><SuccessBanner text={msg} /></div>}
    </div>
  )
}
