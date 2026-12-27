import { useEffect, useState } from 'react'
import { ErrorBanner, LoadingState, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { DEC_SQL, friendlySqlError, getTermData, startTerm } from '../../../hifdh/api'
import { buildTermView, type StudentView } from '../../../hifdh/model'
import { useTerm } from '../../../hifdh/TermContext'

/** The last juz set in a term: where the student starts the next one. */
function lastJuz(sv: StudentView): number | null {
  let juz: number | null = null
  for (const j of sv.juz.values()) juz = j ?? juz
  return juz
}

/**
 * A2 and point 52: a new term. The admin ticks who is continuing from the
 * term before; only they are copied, with their lines, current juz and the
 * total they have memorised so far.
 */
export default function NewTerm() {
  const { session } = useAuth()
  const { group, terms, today, reloadBoot, selectTerm } = useTerm()
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [from, setFrom] = useState<number | null>(terms[0]?.id ?? null)
  const [students, setStudents] = useState<StudentView[] | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    setTicked(new Set())
    setStudents(null)
    if (!session || !from) return
    let alive = true
    getTermData(session.token, from)
      .then((p) => alive && setStudents(buildTermView(p, today).students.filter((s) => s.student.status === 'active')))
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Could not load the students.'))
    return () => {
      alive = false
    }
  }, [session, from, today])

  if (!group) return null
  const all = !!students?.length && ticked.size === students.length

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!session || !group) return
    if (from && ticked.size === 0) {
      setError('Tick the students who are continuing, or choose “Start with no students”.')
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      const chosen = (students ?? []).filter((s) => ticked.has(s.student.id))
      const id = await startTerm(
        session.token,
        group.id,
        name,
        start,
        from,
        chosen.map((s) => ({ student_id: s.student.id, pages_before: s.totals.totalMemorised, juz: lastJuz(s) })),
      )
      setMessage(`${name} created with 10 weekly classes${from ? ` and ${chosen.length} student${chosen.length === 1 ? '' : 's'}` : ''}.`)
      setName('')
      setStart('')
      setTicked(new Set())
      await reloadBoot()
      selectTerm(id)
    } catch (err) {
      setError(friendlySqlError(err, DEC_SQL))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card">
      <h2 className="mt-0">New {group.name} term</h2>
      <form onSubmit={submit}>
        <div className="flex gap-3 flex-wrap">
          <div className="field" style={{ flex: 2, minWidth: 200 }}>
            <label htmlFor="tm-name">Name</label>
            <input id="tm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spring 2027" required />
          </div>
          <div className="field">
            <label htmlFor="tm-start">First class date</label>
            <input id="tm-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="tm-copy">Students</label>
          <select id="tm-copy" value={from ?? ''} onChange={(e) => setFrom(e.target.value ? Number(e.target.value) : null)}>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                Choose who is continuing from {t.name}
              </option>
            ))}
            <option value="">Start with no students</option>
          </select>
        </div>
        {from &&
          (!students ? (
            !error && <LoadingState />
          ) : (
            <fieldset className="pick-list">
              <legend>Who is continuing? ({ticked.size} ticked)</legend>
              <label className="tick-box">
                <input type="checkbox" checked={all} onChange={() => setTicked(all ? new Set() : new Set(students.map((s) => s.student.id)))} />
                <b>Select all ({students.length})</b>
              </label>
              <div className="pick-list__grid">
                {students.map(({ student: s, totals }) => (
                  <label key={s.id} className="tick-box">
                    <input
                      type="checkbox"
                      checked={ticked.has(s.id)}
                      onChange={() =>
                        setTicked((prev) => {
                          const next = new Set(prev)
                          if (!next.delete(s.id)) next.add(s.id)
                          return next
                        })
                      }
                    />
                    <span>
                      {s.display_name} <small className="muted">{totals.totalMemorised} pages</small>
                    </span>
                  </label>
                ))}
              </div>
              <p className="field-hint">
                Each student takes their lines, current juz and the total shown here into the new term. Results and weekly targets are not
                copied. Create the term once the last class has been filled in, so the totals are complete. Students marked left are not
                listed; bring them back under Returning students.
              </p>
            </fieldset>
          ))}
        {error && <ErrorBanner text={error} />}
        {message && <SuccessBanner text={message} />}
        <button type="submit" className="btn btn-primary" disabled={busy || (!!from && !students)}>
          {busy ? 'Creating…' : 'Create term'}
        </button>
      </form>
    </div>
  )
}
