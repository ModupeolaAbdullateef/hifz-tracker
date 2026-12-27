/**
 * The Weekly Record for one student and one week (review of 27/11/2026,
 * sections 9.7 and 9.9, option B "coloured icons").
 *
 * Teachers and students see the same screen (point 40):
 * - teacher: fills in New Hifdh, previous pages, Tajweed, any juz test,
 *   Absent and the teacher's note; reads the student's revision;
 * - student: writes their revision only; everything else is read only;
 * - view: everything read only (the admin looking at an ended class).
 *
 * Point 43 (30/11/2026): no "More details". The screen ends with Teacher
 * notes; the full 10 weeks are on the student record page (onRecord).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { formatUKDate } from '../lib/dates'
import { Icon } from '../ui'
import { colourClass } from './components'
import { selfCheckKey, type StudentView } from './model'
import { classifyResult, normaliseValue, type Line, type Week, type WeekCell } from './rules'
import { entryColour } from './StaffCells'
import {
  newHifdhLine,
  overallTarget,
  plannedPages,
  prevLine,
  revisionLines,
  tajweedLine,
  targetText,
  termProgress,
  testThisWeek,
} from './weekly'

export type WeekMode = 'teacher' | 'student' | 'view'

export interface WeekScreenProps {
  sv: StudentView
  week: Week
  weeks: Week[]
  mode: WeekMode
  /** Back to the list of students (teachers). */
  onBack?: () => void
  /** Move to another week. */
  onWeek?: (week: number) => void
  onResult?: (lineId: string, value: string, note?: string | null) => Promise<void>
  onAbsent?: (absent: boolean) => Promise<void>
  onWeekNote?: (text: string) => Promise<void>
  onRevision?: (lineId: string, text: string) => Promise<void>
  /** Point 55: students tick "I listened to my partner" and "My partner listened to me". */
  onPartnerCheck?: (iListened: boolean, partnerListened: boolean) => Promise<void>
  /** A teacher viewing their own linked student record writes their own revision (post-live feedback 1). */
  ownRevision?: boolean
  /** Opens the student record page with the full 10 weeks (point 43). */
  onRecord?: () => void
  /** Teachers: the Current juz field (T5). */
  juzField?: ReactNode
  /** The save status, kept in view under the week bar (feedback 09/12/2026). */
  status?: ReactNode
  /** Feedback 10/12/2026: only the admin marks Absent; teachers see it read only. */
  canAbsent?: boolean
  /** Feedback 10/12/2026: "Mark as done" moves the student to Done; also used to undo. */
  onDone?: (done: boolean) => Promise<void>
}

/** First part of a label: "New Hifdh - Juz 29 · 2 pages a week" -> "New Hifdh". */
function shortLabel(label: string): string {
  return label.split(/\s+[-–·]\s+/)[0].trim() || label
}

export default function WeekScreen(props: WeekScreenProps) {
  const { sv, week, weeks, mode, onBack, onWeek, onRecord, juzField, status: statusBar } = props
  const [error, setError] = useState<string | null>(null)
  const teacher = mode === 'teacher'
  const w = week.week_number
  const absent = sv.absentWeeks.has(w)
  const juz = sv.juz.get(w)
  const target = overallTarget(sv)
  const progress = termProgress(sv)
  const status = sv.totals.status
  const idx = weeks.findIndex((x) => x.week_number === w)
  const prevWeek = idx > 0 ? weeks[idx - 1] : null
  const nextWeek = idx >= 0 && idx < weeks.length - 1 ? weeks[idx + 1] : null

  async function run(fn: () => Promise<void>) {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  const cellOf = (line: Line | null) => (line ? sv.cells.get(line.id)?.find((c) => c.week === w) : undefined)
  const nh = newHifdhLine(sv)
  const prev = prevLine(sv)
  const tajweed = tajweedLine(sv)
  const revisions = revisionLines(sv)
  const test = testThisWeek(sv, w)
  // Any other line with a done row (e.g. an extra Istidraak line) still gets a section.
  const shown = new Set([nh?.id, prev?.id, tajweed?.id, ...revisions.map((l) => l.id)])
  const others = sv.lines.filter((l) => l.has_done && !shown.has(l.id) && l.type !== 'juz_tests' && l.type !== 'planned_pages')
  const note = sv.weekNotes.get(w)

  return (
    <div className="wk">
      <div className="wk-top">
        <div className="wk-bar">
          {onBack && (
            <button type="button" className="wk-iconbtn" onClick={onBack} aria-label="Back to the list of students">
              <Icon name="back" />
            </button>
          )}
          <span className="wk-bar__title">
            Week {w} · {formatUKDate(week.class_date)}
          </span>
          {onWeek && (
            <span className="wk-bar__nav">
              <button
                type="button"
                className="wk-iconbtn"
                disabled={!prevWeek}
                onClick={() => prevWeek && onWeek(prevWeek.week_number)}
                aria-label="Previous week"
              >
                <Icon name="chevron" className="ico flip" />
              </button>
              <button
                type="button"
                className="wk-iconbtn"
                disabled={!nextWeek}
                onClick={() => nextWeek && onWeek(nextWeek.week_number)}
                aria-label="Next week"
              >
                <Icon name="chevron" />
              </button>
            </span>
          )}
        </div>

        {statusBar}
        {/* Feedback 09/12/2026: errors stay in view at the top, not below Teacher notes where nobody saw them. */}
        {error && (
          <p className="wk-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="wk-name">
        <div className="wk-name__main">
          <h2 className={sv.student.is_teacher ? 'teacher-name' : ''}>{sv.student.display_name}</h2>
          <div className="wk-name__sub">
            {juz ? `Juz ${juz}` : 'Juz not set'}
            {target && (
              <>
                {' · '}
                <b>Target {target}</b>
              </>
            )}
          </div>
          <div className="wk-name__sub">
            {sv.partners.length === 0
              ? 'Partner: not paired yet'
              : `${sv.partners.length > 1 ? 'Partners' : 'Partner'}: ${sv.partners.join(' & ')}`}
          </div>
          {(juzField || onRecord) && (
            <div className="wk-name__links">
              {juzField}
              {onRecord && (
                <button type="button" className="wk-reclink" onClick={onRecord}>
                  10-week record
                </button>
              )}
            </div>
          )}
        </div>
        {/* Feedback 10/12/2026: Mark as done sits just under Absent. */}
        <div className="wk-actions">
          {teacher && props.canAbsent ? (
            <button
              type="button"
              className={`wk-absent ${absent ? 'is-on' : ''}`}
              aria-pressed={absent}
              onClick={() => run(() => props.onAbsent!(!absent))}
            >
              Absent
            </button>
          ) : (
            absent && <span className="wk-absent is-on">Absent</span>
          )}
          {mode !== 'student' && !absent && (
            <DoneBar
              doneBy={sv.doneWeeks.get(w)}
              done={sv.doneWeeks.has(w)}
              onDone={props.onDone && ((d) => run(() => props.onDone!(d)))}
            />
          )}
        </div>
        <div className="wk-progress" title="Pages memorised this term against this term's target">
          <span className="num">
            {progress.done} / {progress.target} pages this term
          </span>
          <span className="wk-progress__bar" aria-hidden="true">
            <i style={{ width: `${progress.pct}%` }} />
          </span>
          {status && <span className={`wk-status ${status === 'Behind' ? 'is-behind' : ''}`}>{status}</span>}
        </div>
      </div>

      {week.cancelled ? (
        <p className="wk-msg">No class this week.</p>
      ) : absent ? (
        <p className="wk-msg">
          {teacher && props.canAbsent
            ? 'Marked absent: every item this week is recorded as Absent, and the student counts as done. Tap Absent again to undo.'
            : teacher
              ? 'Marked absent by the admin: this student counts as done for the week.'
              : mode === 'student'
                ? 'You were marked absent this week.'
                : 'Marked absent this week.'}
        </p>
      ) : (
        <>
          {nh && (
            <NewHifdhSection
              key={`${nh.id}:${w}:${cellOf(nh)?.result?.value ?? ''}`}
              sv={sv}
              line={nh}
              cell={cellOf(nh)}
              teacher={teacher}
              onSave={(v) => run(() => props.onResult!(nh.id, v))}
            />
          )}

          {test && (
            <Section tone="test" icon="J" title="Juz test" sub={test.cell.target ?? ''}>
              <div className="wk-btns wk-btns--3">
                {(['Pass', 'Fail', 'Redo'] as const).map((v) => (
                  <ResultChoice
                    key={v}
                    label={v}
                    on={test.cell.result?.value === v}
                    colour={v === 'Pass' ? 'test-pass' : 'test-fail'}
                    disabled={!teacher}
                    onClick={() => run(() => props.onResult!(test.line.id, test.cell.result?.value === v ? '' : v))}
                  />
                ))}
              </div>
              <Initials cell={test.cell} />
            </Section>
          )}

          {prev && (
            <YesNoPart
              key={`${prev.id}:${w}`}
              tone="prev"
              icon={/whole/i.test(prev.label) ? 'W' : '5'}
              title={prev.label}
              sub={targetText(sv, prev, cellOf(prev))}
              cell={cellOf(prev)}
              teacher={teacher}
              onSave={(v) => run(() => props.onResult!(prev.id, v))}
            />
          )}

          {tajweed && (
            <Section tone="tajweed" icon="T" title={shortLabel(tajweed.label)} sub={cellOf(tajweed)?.target ?? undefined}>
              <div className="wk-btns wk-btns--2">
                {(['Y', 'N'] as const).map((v) => (
                  <ResultChoice
                    key={v}
                    label={v}
                    on={cellOf(tajweed)?.result?.value === v}
                    colour={v === 'Y' ? 'green' : 'red'}
                    disabled={!teacher}
                    onClick={() => run(() => props.onResult!(tajweed.id, cellOf(tajweed)?.result?.value === v ? '' : v))}
                  />
                ))}
              </div>
              <Initials cell={cellOf(tajweed)} />
            </Section>
          )}

          {others.map((line) => (
            <YesNoPart
              key={`${line.id}:${w}`}
              tone="other"
              icon={shortLabel(line.label).charAt(0).toUpperCase()}
              title={shortLabel(line.label)}
              sub={targetText(sv, line, cellOf(line))}
              cell={cellOf(line)}
              teacher={teacher}
              onSave={(v) => run(() => props.onResult!(line.id, v))}
            />
          ))}

          {revisions.map((line) => (
            <RevisionSection
              key={`${line.id}:${w}`}
              sv={sv}
              line={line}
              cell={cellOf(line)}
              week={w}
              mode={mode}
              own={!!props.ownRevision}
              onSave={props.onRevision ? (text) => run(() => props.onRevision!(line.id, text)) : undefined}
            />
          ))}

          {(sv.partners.length > 0 || sv.partnerChecks.has(w)) && (
            <PartnerSection
              key={`partner:${w}`}
              several={sv.partners.length > 1}
              iListened={!!sv.partnerChecks.get(w)?.i_listened}
              partnerListened={!!sv.partnerChecks.get(w)?.partner_listened}
              onSave={mode === 'student' && props.onPartnerCheck ? (i, p) => run(() => props.onPartnerCheck!(i, p)) : undefined}
            />
          )}
        </>
      )}

      {!week.cancelled && (
        <Section tone="notes" icon="✎" title="Teacher notes">
          {teacher ? (
            <NoteBox
              key={`${sv.student.id}:${w}:${note?.text ?? ''}`}
              initial={note?.text ?? ''}
              onSave={(t) => run(() => props.onWeekNote!(t))}
            />
          ) : note ? (
            <div className="wk-readbox">
              <p>{note.text}</p>
              <small>{note.author}</small>
            </div>
          ) : (
            <p className="wk-empty">{mode === 'student' ? 'No note from your teacher this week.' : 'No note this week.'}</p>
          )}
        </Section>
      )}
    </div>
  )
}

function Section({
  tone,
  icon,
  title,
  sub,
  aside,
  children,
}: {
  tone: string
  icon: string
  title: string
  sub?: string | null
  aside?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className={`wk-sec wk-sec--${tone}`}>
      <div className="wk-sec__head">
        <span className="wk-ic" aria-hidden="true">
          {icon}
        </span>
        <div className="wk-sec__title">
          <h3>{title}</h3>
          {sub && <span className="wk-sec__sub">{sub}</span>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

function ResultChoice({
  label,
  on,
  colour,
  disabled,
  onClick,
}: {
  label: string
  on: boolean
  colour: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className={`wk-choice ${on ? `is-on c-${colour}` : ''}`} aria-pressed={on} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  )
}

function Initials({ cell }: { cell: WeekCell | undefined }) {
  if (!cell?.result?.initials) return null
  return <p className="wk-initials">Marked by {cell.result.initials}</p>
}

/** Point 30: one box, the number of pages done. Green when it meets the target, amber when lower. */
function NewHifdhSection({
  sv,
  line,
  cell,
  teacher,
  onSave,
}: {
  sv: StudentView
  line: Line
  cell: WeekCell | undefined
  teacher: boolean
  onSave: (value: string) => void
}) {
  const value = cell?.result?.value ?? ''
  const planned = cell ? plannedPages(sv, cell.week) : null
  const shownValue = value === 'Y' && planned !== null ? String(planned) : value
  const [text, setText] = useState(shownValue)
  useEffect(() => setText(shownValue), [shownValue])
  const colour = cell && (cell.result || cell.kind === 'absent') ? colourClass(entryColour(cell)) : ''

  function commit() {
    const raw = text.trim()
    if (raw === shownValue) return
    if (!raw) return onSave('')
    const v = normaliseValue(raw)
    if (!v || classifyResult(v) === 'absent') {
      setText(shownValue)
      return
    }
    onSave(v)
  }

  return (
    <Section
      tone="nh"
      icon={shortLabel(line.label).charAt(0).toUpperCase() || 'N'}
      title={shortLabel(line.label)}
      sub={targetText(sv, line, cell)}
      aside={
        teacher ? (
          <input
            className={`wk-nhbox ${colour}`}
            inputMode="decimal"
            aria-label={`${shortLabel(line.label)}: pages done`}
            placeholder="–"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        ) : (
          <span className={`wk-nhbox ${colour}`} aria-label="Pages done">
            {shownValue || '–'}
          </span>
        )
      }
    >
      <Initials cell={cell} />
    </Section>
  )
}

/** Point 31: Y / N / Part, no Absent button. */
function YesNoPart({
  tone,
  icon,
  title,
  sub,
  cell,
  teacher,
  onSave,
}: {
  tone: string
  icon: string
  title: string
  sub: string | null
  cell: WeekCell | undefined
  teacher: boolean
  onSave: (value: string) => void
}) {
  const value = cell?.result?.value ?? ''
  const isPart = cell?.kind === 'part'
  const [partOpen, setPartOpen] = useState(isPart)
  const [part, setPart] = useState(isPart ? value : '')
  const toggle = (v: string) => onSave(value === v ? '' : v)

  return (
    <Section tone={tone} icon={icon} title={title} sub={sub}>
      <div className="wk-btns wk-btns--3">
        <ResultChoice label="Y" on={value === 'Y'} colour="green" disabled={!teacher} onClick={() => toggle('Y')} />
        <ResultChoice label="N" on={value === 'N'} colour="red" disabled={!teacher} onClick={() => toggle('N')} />
        <ResultChoice
          label={isPart ? `Part ${value}` : 'Part'}
          on={isPart}
          colour="amber"
          disabled={!teacher}
          onClick={() => {
            if (isPart) {
              onSave('')
              setPart('')
              setPartOpen(false)
            } else setPartOpen((o) => !o)
          }}
        />
      </div>
      {teacher && partOpen && !isPart && (
        <div className="wk-partrow">
          <label htmlFor={`part-${cell?.week}-${title}`}>Pages done</label>
          <input
            id={`part-${cell?.week}-${title}`}
            inputMode="decimal"
            value={part}
            autoFocus
            onChange={(e) => setPart(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
            onBlur={() => {
              const v = normaliseValue(part)
              if (classifyResult(v) === 'part') onSave(v)
            }}
          />
        </div>
      )}
      <Initials cell={cell} />
    </Section>
  )
}

/** Point 33: the student writes their revision; teachers read it. */
function RevisionSection({
  sv,
  line,
  cell,
  week,
  mode,
  own,
  onSave,
}: {
  sv: StudentView
  line: Line
  cell: WeekCell | undefined
  week: number
  mode: WeekMode
  own?: boolean
  onSave?: (text: string) => void
}) {
  const written = sv.revisionText.get(selfCheckKey(line.id, week)) ?? ''
  const [text, setText] = useState(written)
  const [saved, setSaved] = useState(false)
  useEffect(() => setText(written), [written])
  const marked = cell?.result && cell.result.updated_by !== 'Student' ? cell.result : null

  return (
    <Section
      tone="rev"
      icon="R"
      title={shortLabel(line.label)}
      sub={targetText(sv, line, cell)}
      aside={<span className="wk-by">{own ? 'Your own revision' : 'Written by student'}</span>}
    >
      {(mode === 'student' || own) && onSave ? (
        <form
          className="wk-revform"
          onSubmit={(e) => {
            e.preventDefault()
            onSave(text)
            setSaved(true)
          }}
        >
          <textarea
            aria-label="My revision this week"
            value={text}
            maxLength={1000}
            placeholder="e.g. Revised 30 3rd 1/4 with my revision partner on Tuesday."
            onChange={(e) => {
              setText(e.target.value)
              setSaved(false)
            }}
          />
          <div className="wk-revform__foot">
            <button type="submit" className="btn btn-primary btn-sm" disabled={text.trim() === written}>
              Save my revision
            </button>
            {saved && text.trim() === written && <span className="wk-saved">Saved</span>}
          </div>
        </form>
      ) : written ? (
        <div className="wk-readbox">
          <p>{written}</p>
        </div>
      ) : (
        <p className="wk-empty">{mode === 'student' ? 'Not written yet.' : 'The student has not written their revision yet.'}</p>
      )}
      {marked && (
        <p className="wk-initials">
          Recorded: {marked.value}
          {marked.initials ? ` ${marked.initials}` : ''}
        </p>
      )}
    </Section>
  )
}

/** Point 55: ticked by the student; the teacher sees both. */
function PartnerSection({
  several,
  iListened,
  partnerListened,
  onSave,
}: {
  several: boolean
  iListened: boolean
  partnerListened: boolean
  onSave?: (iListened: boolean, partnerListened: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  async function save(i: boolean, p: boolean) {
    setBusy(true)
    await onSave?.(i, p)
    setBusy(false)
  }
  return (
    <Section
      tone="partner"
      icon="P"
      title={several ? 'Revision partners' : 'Revision partner'}
      aside={<span className="wk-by">Ticked by student</span>}
    >
      <div className="wk-partner">
        <label className="tick-box">
          <input type="checkbox" checked={iListened} disabled={!onSave || busy} onChange={(e) => void save(e.target.checked, partnerListened)} />
          <span>I listened to my partner</span>
        </label>
        <label className="tick-box">
          <input type="checkbox" checked={partnerListened} disabled={!onSave || busy} onChange={(e) => void save(iListened, e.target.checked)} />
          <span>My partner listened to me</span>
        </label>
      </div>
    </Section>
  )
}

/** Point 36: the teacher's note for this student and week, saved when you leave the box. */
function NoteBox({ initial, onSave }: { initial: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial)
  return (
    <textarea
      className="wk-note"
      aria-label="Teacher notes for this week"
      placeholder="Add a note about this week's recitation…"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() !== initial.trim()) onSave(text)
      }}
    />
  )
}

/**
 * Feedback 10/12/2026: the student moves to Done only when a teacher or the
 * admin taps this, however much is filled in. Undo puts them back in To do.
 */
function DoneBar({ done, doneBy, onDone }: { done: boolean; doneBy: string | null | undefined; onDone?: (done: boolean) => void }) {
  if (done) {
    return (
      <div className="wk-done is-done" title={doneBy ? `Marked done by ${doneBy}` : undefined}>
        <span className="wk-done__label">Done ✓</span>
        {onDone && (
          <button type="button" className="wk-done__undo" onClick={() => onDone(false)}>
            Undo
          </button>
        )}
      </div>
    )
  }
  if (!onDone) return null
  return (
    <button type="button" className="wk-done__btn" onClick={() => onDone(true)}>
      Mark as done
    </button>
  )
}
