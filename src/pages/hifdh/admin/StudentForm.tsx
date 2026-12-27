/**
 * A3: the one form for a student (Add a Student, and Edit on the Students
 * page). Set-up detail lives here, for the admin only (A12): lines, the
 * previous pages type (9.8), the overall target (point 38), weekly pages
 * and the Quran memorisation grid (juz 1-30).
 */
import { useEffect, useMemo, useState } from 'react'
import { ErrorBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { friendlySqlError, getMemorised, setMemorised, studentSetup, upsertStudent } from '../../../hifdh/api'
import { copyText, studentLink } from '../../../hifdh/components'
import { juzPageRange, juzProgress, pageRange, shadeLevel, TOTAL_PAGES } from '../../../hifdh/quran'
import { QuranMapEditor } from '../../../hifdh/StudentExtras'
import { useTerm } from '../../../hifdh/TermContext'
import { LINE_TEMPLATES, PREV_PAGES_OPTIONS, type AdminStudent } from '../../../hifdh/types'

export function nextCode(students: AdminStudent[], prefix: string): string {
  const nums = students
    .map((s) => new RegExp(`^${prefix}(\\d+)$`, 'i').exec(s.code))
    .filter(Boolean)
    .map((m) => Number(m![1]))
  const next = (nums.length ? Math.max(...nums) : 0) + 1
  return `${prefix}${String(next).padStart(2, '0')}`
}

/** The line choices on the form; the previous pages line is chosen separately (9.8). */
const LINE_CHOICES = LINE_TEMPLATES.filter((t) => t.type !== 'prev5')
const DEFAULT_LINES = ['New Hifdh', 'Planned pages', 'Juz', 'Revision', 'Juz tests']

type PrevChoice = 'five' | 'whole' | 'none'

export interface CreatedStudent {
  id: string
  name: string
  link: string
  pin: string
}

export default function StudentForm({
  student,
  students,
  onDone,
  onCancel,
}: {
  /** Leave out to add a new student. */
  student?: AdminStudent
  students: AdminStudent[]
  onDone: (result: { created?: CreatedStudent; message: string }) => void
  onCancel?: () => void
}) {
  const { session } = useAuth()
  const { group, term, reloadTerm } = useTerm()
  const isNew = !student
  const prefix = (group?.name ?? 'S').charAt(0).toUpperCase()
  const [name, setName] = useState(student?.display_name ?? '')
  const [code, setCode] = useState(student?.code ?? '')
  const [notes, setNotes] = useState(student?.notes ?? '')
  const [target, setTarget] = useState(student?.overall_target ?? '')
  const [pagesBefore, setPagesBefore] = useState('')
  const [startingJuz, setStartingJuz] = useState('')
  const [weeklyPages, setWeeklyPages] = useState('')
  const [lines, setLines] = useState<string[]>(DEFAULT_LINES)
  const [prev, setPrev] = useState<PrevChoice>('five')
  const [pages, setPages] = useState<Set<number>>(new Set())
  const [pagesLoaded, setPagesLoaded] = useState(isNew)
  const [pagesChanged, setPagesChanged] = useState(false)
  const [detail, setDetail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!student || !session) return
    let alive = true
    getMemorised(session.token, student.id)
      .then((p) => {
        if (!alive) return
        setPages(new Set(p ?? []))
        setPagesLoaded(true)
      })
      .catch(() => alive && setPagesLoaded(true))
    return () => {
      alive = false
    }
  }, [student, session])

  const progress = useMemo(() => juzProgress(pages), [pages])

  function toggleJuz(juz: number) {
    const [from, to] = juzPageRange(juz)
    const list = pageRange(from, to)
    const full = list.every((p) => pages.has(p))
    setPages((prevPages) => {
      const next = new Set(prevPages)
      for (const p of list) {
        if (full) next.delete(p)
        else next.add(p)
      }
      return next
    })
    setPagesChanged(true)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!session || !group) return
    setBusy(true)
    setError(null)
    try {
      const chosen = LINE_CHOICES.filter((t) => lines.includes(t.label))
      // Keep the usual order: New Hifdh, Planned pages, Juz, previous pages, then the rest.
      const prevLine = prev === 'none' ? [] : [PREV_PAGES_OPTIONS[prev]]
      const ordered = [
        ...chosen.filter((t) => ['new_hifdh', 'planned_pages', 'juz'].includes(t.type)),
        ...prevLine,
        ...chosen.filter((t) => !['new_hifdh', 'planned_pages', 'juz'].includes(t.type)),
      ]
      const res = await upsertStudent(session.token, {
        id: student?.id ?? null,
        groupId: group.id,
        code: code || nextCode(students, prefix),
        displayName: name,
        notes: notes || null,
        termId: isNew && term ? term.id : null,
        pagesBefore: isNew && pagesBefore !== '' ? Number(pagesBefore) : null,
        startingJuz: isNew && startingJuz !== '' ? Number(startingJuz) : null,
        lines: isNew ? ordered : [],
      })
      const id = res.id ?? student?.id
      const warnings: string[] = []
      if (id) {
        try {
          if (isNew || target !== (student?.overall_target ?? '')) {
            await studentSetup(session.token, id, isNew && term ? term.id : null, target || null, isNew ? weeklyPages || null : null)
          }
        } catch (err) {
          warnings.push(friendlySqlError(err))
        }
        if (pagesChanged) {
          try {
            await setMemorised(session.token, id, [...pages].sort((a, b) => a - b))
          } catch (err) {
            warnings.push(friendlySqlError(err))
          }
        }
      }
      await reloadTerm()
      const extra = warnings.length ? ` Not saved: ${[...new Set(warnings)].join(' ')}` : ''
      if (isNew) {
        onDone({ created: { id: res.id, name, link: studentLink(res.link_token), pin: res.pin }, message: `${name} added.${extra}` })
      } else {
        onDone({ message: `${name} updated everywhere. Their link and PIN are unchanged.${extra}` })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="student-form">
      <div className="flex gap-3 flex-wrap">
        <div className="field" style={{ flex: 2, minWidth: 200 }}>
          <label htmlFor="st-name">Name</label>
          <input id="st-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="field" style={{ flex: 1, minWidth: 100 }}>
          <label htmlFor="st-code">ID</label>
          <input id="st-code" value={code} placeholder={nextCode(students, prefix)} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </div>
      </div>

      <div className="flex gap-3 flex-wrap">
        <div className="field" style={{ flex: 1, minWidth: 180 }}>
          <label htmlFor="st-target">Overall target</label>
          <input id="st-target" value={target} placeholder="e.g. Juz 6+7" onChange={(e) => setTarget(e.target.value)} />
          <p className="field-hint">Shown in bold next to the current juz, for teachers and the student.</p>
        </div>
        {isNew && (
          <div className="field" style={{ flex: 1, minWidth: 160 }}>
            <label htmlFor="st-weekly">New Hifdh pages a week</label>
            <input id="st-weekly" inputMode="decimal" value={weeklyPages} placeholder="e.g. 2.5" onChange={(e) => setWeeklyPages(e.target.value)} />
            <p className="field-hint">Fills Planned pages for every week of {term?.name ?? 'the term'}.</p>
          </div>
        )}
      </div>

      {isNew && (
        <>
          <div className="flex gap-3 flex-wrap">
            <div className="field">
              <label htmlFor="st-pages">Pages memorised before term</label>
              <input id="st-pages" type="number" step={0.5} value={pagesBefore} onChange={(e) => setPagesBefore(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="st-juz">Starting juz</label>
              <input id="st-juz" type="number" min={1} max={30} value={startingJuz} onChange={(e) => setStartingJuz(e.target.value)} />
            </div>
          </div>

          <fieldset className="field" style={{ border: 'none', padding: 0 }}>
            <legend>Previous pages</legend>
            <div className="flex gap-2 flex-wrap">
              {(
                [
                  ['five', '5 previous pages'],
                  ['whole', 'Whole Hifdh'],
                  ['none', 'None'],
                ] as [PrevChoice, string][]
              ).map(([k, label]) => (
                <label key={k} className="tick-box">
                  <input type="radio" name="st-prev" checked={prev === k} onChange={() => setPrev(k)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <p className="field-hint">Some students revise their whole Hifdh as their previous pages. A student has one previous pages line.</p>
          </fieldset>

          <fieldset className="field" style={{ border: 'none', padding: 0 }}>
            <legend>Lines to create {term ? `in ${term.name}` : '(create a term first)'}</legend>
            <div className="flex gap-2 flex-wrap">
              {LINE_CHOICES.map((t) => (
                <label key={t.label} className="tick-box">
                  <input
                    type="checkbox"
                    checked={lines.includes(t.label)}
                    onChange={(e) => setLines(e.target.checked ? [...lines, t.label] : lines.filter((x) => x !== t.label))}
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
            <p className="field-hint">Tick Tajweed only for students who have Tajweed.</p>
          </fieldset>
        </>
      )}

      <fieldset className="field qgrid" style={{ border: 'none', padding: 0 }}>
        <legend>
          Quran memorisation <span className="muted small">· {pages.size} of {TOTAL_PAGES} pages</span>
        </legend>
        {!pagesLoaded ? (
          <p className="muted small">Loading…</p>
        ) : (
          <>
            <p className="field-hint" style={{ marginTop: 0 }}>
              Tap a juz the student has memorised in full. For part of a juz, use “Pick pages”.
            </p>
            <ul className="juz-grid juz-grid--pick">
              {progress.map((j) => (
                <li key={j.juz}>
                  <button
                    type="button"
                    className={`juz-tile shade-${shadeLevel(j.pct)}`}
                    aria-pressed={j.pct === 100}
                    onClick={() => toggleJuz(j.juz)}
                    title={`Juz ${j.juz}: ${j.done} of ${j.total} pages`}
                  >
                    <b>{j.juz}</b>
                    <span>{j.pct === 100 ? '✓' : j.pct ? `${j.pct}%` : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-sm" onClick={() => setDetail(true)}>
              Pick pages…
            </button>
          </>
        )}
      </fieldset>

      <div className="field">
        <label htmlFor="st-notes">Admin notes (not shown to the student)</label>
        <textarea id="st-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {error && <ErrorBanner text={error} />}
      <div className="flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : isNew ? 'Add student' : 'Save changes'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      {detail && (
        <QuranMapEditor
          name={name || 'New student'}
          initial={[...pages]}
          onClose={() => setDetail(false)}
          onSave={async (list) => {
            setPages(new Set(list))
            setPagesChanged(true)
          }}
        />
      )}
    </form>
  )
}

export function NewStudentCard({ name, link, pin, onUndo, onClose }: CreatedStudent & { onUndo: () => void; onClose: () => void }) {
  const message = `Assalamu alaikum ${name}. Your Hifdh record: ${link} \nYour PIN: ${pin}\nOr tap Student login on the website and enter your name and PIN.`
  return (
    <div className="warning-box" style={{ marginTop: 16 }}>
      <p className="mt-0">
        <strong>{name} added.</strong> Send them their personal link and PIN:
      </p>
      <div className="copy-row">
        <code>{link}</code>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(link)}>
          Copy link
        </button>
      </div>
      <p>
        PIN: <strong style={{ fontSize: '1.2rem', letterSpacing: 2 }}>{pin}</strong>
      </p>
      <div className="flex gap-2 flex-wrap">
        <a className="btn btn-secondary btn-sm" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Done
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onUndo}>
          Undo: added by mistake
        </button>
      </div>
    </div>
  )
}
