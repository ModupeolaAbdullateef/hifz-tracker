import { useState } from 'react'
import { ErrorBanner } from '../components/LoadingAndEmpty'
import { formatUKDate } from '../lib/dates'
import { Panel } from '../ui'
import { DEC_SQL, friendlySqlError, studentFocus } from './api'
import type { StudentView } from './model'
import type { Week } from './rules'
import type { FocusItem, TermPayload } from './types'
import { revisionLines } from './weekly'

/** Point 57: the student's own revision focus for the week, ticked each time they revisit it. */
export default function StudentTargets({
  sv,
  payload,
  week,
  link,
  pin,
  onReload,
}: {
  sv: StudentView
  payload: TermPayload
  week: Week
  link: string
  pin: string
  onReload: () => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const focus = payload.focus ?? []
  const now = focus.filter((f) => f.week === week.week_number)
  const earlier = focus.filter((f) => f.week !== week.week_number).sort((a, b) => b.week - a.week)

  // The revision set for this week can be added in one tap.
  const suggested = [
    ...new Set(
      revisionLines(sv)
        .map((l) => sv.cells.get(l.id)?.find((c) => c.week === week.week_number)?.target)
        .filter((t): t is string => !!t),
    ),
  ].filter((t) => !now.some((f) => f.text === t))

  async function save(id: string | null, value: string, times: number | null) {
    setBusy(true)
    setError(null)
    try {
      await studentFocus(link, pin, payload.term.id, week.week_number, id, value, times)
      if (!id) setText('')
      await onReload()
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    } finally {
      setBusy(false)
    }
  }

  const revisited = (f: FocusItem) => (f.times === 0 ? 'Not revisited yet' : f.times === 1 ? 'Revisited once' : `Revisited ${f.times} times`)

  return (
    <div className="stack">
      <Panel title={`My targets · week ${week.week_number}, ${formatUKDate(week.class_date)}`}>
        <p className="muted" style={{ marginTop: 0 }}>
          Choose what you want to work on this week, then tap the tick each time you go back to it. Only you see these.
        </p>
        {error && <ErrorBanner text={error} />}
        {now.length > 0 && (
          <ul className="focus-list">
            {now.map((f) => (
              <li key={f.id}>
                <div>
                  <b>{f.text}</b>
                  <span className="muted">{revisited(f)}</span>
                </div>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => save(f.id, f.text, f.times + 1)}>
                  ✓ I revisited it
                </button>
                {f.times > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save(f.id, f.text, f.times - 1)}>
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  aria-label={`Remove ${f.text}`}
                  onClick={() => window.confirm(`Remove “${f.text}” from your targets?`) && void save(f.id, '', null)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save(null, text, null)
          }}
        >
          <div className="field">
            <label htmlFor="focus-text">Surahs, pages or ayahs</label>
            <input id="focus-text" value={text} maxLength={200} placeholder="e.g. Surah Yasin, ayahs 1 to 40" onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="flex gap-2 flex-wrap">
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
              Add target
            </button>
            {suggested.map((t) => (
              <button key={t} type="button" className="btn btn-secondary" disabled={busy} onClick={() => save(null, t, null)}>
                + {t} (this week’s revision)
              </button>
            ))}
          </div>
        </form>
      </Panel>
      {earlier.length > 0 && (
        <Panel title="Earlier weeks">
          <ul className="focus-list">
            {earlier.map((f) => (
              <li key={f.id}>
                <div>
                  <b>{f.text}</b>
                  <span className="muted">
                    Week {f.week} · {revisited(f)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
