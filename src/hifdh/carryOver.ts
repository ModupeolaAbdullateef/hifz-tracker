/**
 * Adding a student to a term with everything carried over: their lines and
 * revision plan (copied by the database from their last term), current juz
 * and total pages memorised so far.
 */
import { bringBackStudents, getStudentHistory, setStudentStatus, upsertLine } from './api'
import { buildTermView, type StudentView } from './model'
import { DEFAULT_TEMPLATE_LABELS, LINE_TEMPLATES, type Term, type TermPayload } from './types'

/** The last juz set in a term: where the student starts the next one. */
export function lastJuz(sv: StudentView): number | null {
  let juz: number | null = null
  for (const j of sv.juz.values()) juz = j ?? juz
  return juz
}

/** Where a student left off before `term`. `history` is their terms, newest first. */
export function leftOff(history: TermPayload[], term: Pick<Term, 'id' | 'start_date'>, today: string): { pages: number; juz: number | null } {
  const others = history.filter((p) => p.term.id !== term.id)
  const before = others.find((p) => p.term.start_date <= term.start_date)
  if (before) {
    const sv = buildTermView(before, today).students[0]
    return sv ? { pages: sv.totals.totalMemorised, juz: lastJuz(sv) } : { pages: 0, juz: null }
  }
  // Only in later terms: what they had when the first of those began.
  return { pages: Number(others[others.length - 1]?.students[0]?.pages_before ?? 0), juz: null }
}

export async function addToTerm(
  token: string,
  term: Term,
  students: { id: string; status: 'active' | 'left' | 'archived' }[],
  today: string,
): Promise<number> {
  const hidden: string[] = []
  const noLines: string[] = []
  let n = 0
  try {
    const items = []
    for (const s of students) {
      // An archived student is left out of the term data, so their total would read as 0.
      if (s.status === 'archived') {
        await setStudentStatus(token, s.id, 'left')
        hidden.push(s.id)
      }
      const history = await getStudentHistory(token, s.id)
      const { pages, juz } = leftOff(history, term, today)
      if (!history.find((p) => p.term.id !== term.id)?.lines.length) noLines.push(s.id)
      items.push({ student_id: s.id, pages_before: pages, juz })
    }
    n = await bringBackStudents(token, term.id, items)
  } catch (e) {
    for (const id of hidden) await setStudentStatus(token, id, 'archived').catch(() => undefined)
    throw e
  }
  // Nothing to copy (never in a term before): the standard lines.
  for (const studentId of noLines) {
    for (const t of LINE_TEMPLATES.filter((x) => DEFAULT_TEMPLATE_LABELS.includes(x.label))) {
      await upsertLine(token, { id: null, termId: term.id, studentId, label: t.label, type: t.type, hasDone: t.has_done, doneLabel: t.done_label })
    }
  }
  return n
}
