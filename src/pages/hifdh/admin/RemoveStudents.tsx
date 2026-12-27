import { useState } from 'react'
import { ErrorBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { deleteStudent, removeEnrolment, setStudentStatus } from '../../../hifdh/api'
import type { AdminStudent, Term } from '../../../hifdh/types'
import { Dialog } from '../../../ui'

export type RemoveAction = 'left' | 'term' | 'delete'

/** Point 53: explains each choice and asks before anything is removed. A permanent choice must be typed out. */
export default function RemoveStudents({
  action,
  list,
  term,
  onClose,
  onDone,
}: {
  action: RemoveAction
  list: AdminStudent[]
  term: Term | null
  onClose: () => void
  onDone: (message: string) => void
}) {
  const { session } = useAuth()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [finished, setFinished] = useState<Set<string>>(new Set())

  const applies = (s: AdminStudent) => (action === 'left' ? s.status === 'active' : action === 'term' ? !!term && s.term_ids.includes(term.id) : true)
  const who = list.filter(applies)
  const todo = who.filter((s) => !finished.has(s.id))
  const skipped = list.length - who.length
  const word = action === 'delete' ? 'DELETE' : action === 'term' ? 'REMOVE' : null
  const count = `${who.length} student${who.length === 1 ? '' : 's'}`

  const text = {
    left: {
      title: 'Mark as left',
      button: 'Mark left',
      explain:
        'Use this when a student stops coming. Nothing is deleted: their record stays, and you can make them active again. They are taken out of their revision pair.',
      done: `${count} marked as left. Their records are kept.`,
    },
    term: {
      title: `Remove from ${term?.name ?? 'term'}`,
      button: 'Remove from term',
      explain: `Use this when a student should not have been in ${term?.name ?? 'this term'}. It permanently deletes their lines, targets, results and attendance for this term. Their other terms are kept. If they have attended any classes, use Mark left instead.`,
      done: `${count} removed from ${term?.name ?? 'the term'}.`,
    },
    delete: {
      title: 'Delete permanently',
      button: 'Delete permanently',
      explain:
        'This permanently deletes the student and everything held about them in every term: results, notes, Quran map and history. It cannot be undone. If they have only stopped coming, use Mark left instead.',
      done: `${count} permanently deleted.`,
    },
  }[action]

  async function go() {
    if (!session) return
    setBusy(true)
    setError(null)
    for (const s of todo) {
      try {
        if (action === 'left') await setStudentStatus(session.token, s.id, 'left')
        else if (action === 'term') await removeEnrolment(session.token, term!.id, s.id)
        else await deleteStudent(session.token, s.id)
        setFinished((prev) => new Set(prev).add(s.id))
      } catch (e) {
        setError(`Stopped at ${s.display_name}: ${e instanceof Error ? e.message : 'please try again.'} The students still listed have not been changed.`)
        setBusy(false)
        return
      }
    }
    onDone(text.done)
  }

  // Closing after a partial run still refreshes the list behind.
  const close = () => (finished.size > 0 ? onDone(`${finished.size} of ${count} changed before it stopped.`) : onClose())

  return (
    <Dialog title={text.title} onClose={busy ? () => undefined : close}>
      <p className={word ? 'warning-box' : undefined}>{text.explain}</p>
      {who.length === 0 ? (
        <p>{action === 'left' ? 'None of these students are active.' : 'None of these students are in this term.'}</p>
      ) : (
        <>
          <ul>
            {todo.map((s) => (
              <li key={s.id}>
                {s.display_name} ({s.code})
              </li>
            ))}
          </ul>
          {skipped > 0 && (
            <p className="field-hint">
              {skipped} other{skipped === 1 ? '' : 's'} you ticked {skipped === 1 ? 'is' : 'are'} not affected (
              {action === 'left' ? 'already left' : 'not in this term'}).
            </p>
          )}
          {word && (
            <div className="field">
              <label htmlFor="rm-word">Type {word} to confirm</label>
              <input id="rm-word" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
        </>
      )}
      {error && <ErrorBanner text={error} />}
      <div className="flex gap-2">
        {who.length > 0 && (
          <button
            type="button"
            className={`btn ${word ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy || (!!word && typed.trim().toUpperCase() !== word)}
            onClick={() => void go()}
          >
            {busy ? 'Working…' : text.button}
          </button>
        )}
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
    </Dialog>
  )
}
