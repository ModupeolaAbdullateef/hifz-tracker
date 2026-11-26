/**
 * Teacher entry, simplified (feedback 24/11/2026, section 9.2):
 * - one row per item (New Hifdh, 5 previous pages, Revision, Juz tests);
 *   the target sits in the cell and the result goes into the same cell;
 * - Planned pages, the "… done" rows and "Revise this week" stay in the data
 *   but are hidden (the admin can show every row);
 * - the current juz is a clear field (T5), and a juz test goes into one week
 *   only (T4).
 */
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { formatUKDate } from '../lib/dates'
import { Dialog, Icon } from '../ui'
import { upsertLine } from './api'
import { colourClass, TargetInput } from './components'
import type { StudentView } from './model'
import { isRevisionLine, isTestText, type CellColour, type Line, type Week, type WeekCell } from './rules'
import { useTerm } from './TermContext'

/** Lines a teacher records against (Planned pages and the Juz row are shown elsewhere). */
export function entryLines(sv: StudentView): Line[] {
  return sv.lines.filter((l) => l.type !== 'planned_pages' && l.type !== 'juz')
}

/** The colour a one-row cell shows: the result once there is one, otherwise the target's own colour. */
export function entryColour(c: WeekCell): CellColour {
  if (c.cancelled) return 'none'
  if (c.isTest) return c.targetColour
  if (c.result || c.kind === 'absent') return c.colour
  return c.targetColour
}

function resultText(c: WeekCell): string {
  if (c.result?.value) return c.result.value
  return c.kind === 'absent' ? 'Absent' : ''
}

// ---------------------------------------------------------------------------
// One row per item
// ---------------------------------------------------------------------------

export function EntrySheet({
  sv,
  weeks,
  currentWeek,
  onOpen,
}: {
  sv: StudentView
  weeks: Week[]
  currentWeek: number
  onOpen: (lineId: string, week: number) => void
}) {
  const lines = entryLines(sv)
  return (
    <div className="hf-grid-wrap">
      <table className="hf-grid hf-grid--entry">
        <thead>
          <tr>
            <th className="row-label">Week</th>
            {weeks.map((w) => (
              <th key={w.week_number} data-current={w.week_number === currentWeek}>
                {w.week_number}
                <small>{formatUKDate(w.class_date).slice(0, 5)}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="student-row">
            <td className="row-label">Juz</td>
            {weeks.map((w) => (
              <td key={w.week_number} data-current={w.week_number === currentWeek} className={w.cancelled ? 'cancelled' : ''}>
                {w.cancelled ? 'No class' : sv.juz.get(w.week_number) ?? ''}
              </td>
            ))}
          </tr>
          {lines.map((line) => (
            <tr key={line.id}>
              <td className="row-label">{line.label}</td>
              {(sv.cells.get(line.id) ?? []).map((c) => (
                <td key={c.week} data-current={c.week === currentWeek} className={c.cancelled ? 'cancelled' : colourClass(entryColour(c))}>
                  {c.cancelled ? (
                    'No class'
                  ) : (
                    <button type="button" className="cellbtn" onClick={() => onOpen(line.id, c.week)} aria-label={`${line.label}, week ${c.week}`}>
                      <span className="ct">{c.target ?? (line.has_done ? '' : '—')}</span>
                      {c.carried && c.plan && c.plan !== c.target && <span className="plan-note">Plan: {c.plan}</span>}
                      {resultText(c) && (
                        <span className="cr">
                          {resultText(c)}
                          {c.result?.initials && <span className="initials"> {c.result.initials}</span>}
                        </span>
                      )}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------------------
// The cell editor: plan, suggestion, result, all for one item in one week
// ---------------------------------------------------------------------------

export function CellDialog({
  sv,
  lineId,
  week,
  onClose,
  onError,
}: {
  sv: StudentView
  lineId: string
  week: number
  onClose: () => void
  onError: (e: string | null) => void
}) {
  const { saveResult, saveTargets, initials } = useTerm()
  const line = sv.lines.find((l) => l.id === lineId)
  const cell = sv.cells.get(lineId)?.find((c) => c.week === week)
  const plannedLine = sv.lines.find((l) => l.type === 'planned_pages')
  const plannedCell = plannedLine ? sv.cells.get(plannedLine.id)?.find((c) => c.week === week) : undefined
  const [part, setPart] = useState(cell?.kind === 'part' ? cell.result?.value ?? '' : '')
  const [who, setWho] = useState(cell?.result?.initials ?? initials)
  const [note, setNote] = useState(cell?.result?.note ?? '')
  if (!line || !cell) return null

  const revision = isRevisionLine(line)
  const value = cell.result?.value ?? ''

  async function run(fn: () => Promise<void>) {
    onError(null)
    try {
      await fn()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  const set = (v: string) => run(() => saveResult(line.id, week, value === v ? '' : v, cell.isTest ? note || null : null, who))

  return (
    <Dialog title={`${line.label} · week ${week}`} onClose={onClose}>
      <div className="muted small" style={{ marginTop: -8 }}>
        {sv.student.display_name} · {formatUKDate(cell.classDate)}
        {sv.juz.get(week) ? ` · Juz ${sv.juz.get(week)}` : ''}
      </div>

      <div className="field">
        <label htmlFor="cd-plan">{cell.isTest ? 'Test' : 'Plan for this week'}</label>
        <TargetInput
          className=""
          value={cell.plan ?? ''}
          revision={revision}
          placeholder={revision ? 'e.g. 30 1st 1/4' : 'e.g. 2.5'}
          ariaLabel="Plan for this week"
          onCommit={(t) => run(() => saveTargets(line.id, 'plan', [{ week, text: t }]))}
        />
        {cell.carried && cell.plan && cell.plan !== cell.target && <p className="field-hint">Carried from a missed week. Due now: {cell.target}</p>}
      </div>

      {line.type === 'new_hifdh' && plannedLine && plannedCell && (
        <div className="field">
          <label htmlFor="cd-pp">Planned pages</label>
          <TargetInput
            className=""
            value={plannedCell.plan ?? ''}
            revision={false}
            placeholder="e.g. 2.5"
            ariaLabel="Planned pages"
            onCommit={(t) => run(() => saveTargets(plannedLine.id, 'plan', [{ week, text: t }]))}
          />
          <p className="field-hint">New Hifdh turns green when this amount is done, amber when part is done.</p>
        </div>
      )}

      {revision && !cell.isTest && (
        <div className="field">
          <label htmlFor="cd-rev">Revise this week</label>
          <div className="formrow">
            <div style={{ flex: 1 }}>
              <TargetInput
                className={cell.overridden ? '' : 'is-suggested'}
                value={cell.overridden ? cell.target ?? '' : ''}
                placeholder={cell.suggestion ? `Suggested: ${cell.suggestion}` : 'No suggestion'}
                revision
                ariaLabel="Revise this week"
                onCommit={(t) => run(() => saveTargets(line.id, 'override', [{ week, text: t.trim() || null }]))}
              />
            </div>
            {cell.overridden && (
              <button type="button" className="btn btn-sm" onClick={() => run(() => saveTargets(line.id, 'override', [{ week, text: null }]))}>
                Reset to suggestion
              </button>
            )}
          </div>
          <p className="field-hint">
            {cell.overridden
              ? `Your typed portion replaces the suggestion (${cell.suggestion ?? 'none'}).`
              : 'The suggestion comes from carry-over. Type to set your own.'}
          </p>
        </div>
      )}

      {line.has_done && (
        <div className="field">
          <span className="lab">{cell.isTest ? 'Result' : 'Done?'}</span>
          <div className="rec-buttons">
            {cell.isTest ? (
              <>
                <ResultButton label="Pass" on={value === 'Pass'} colour="test-pass" onClick={() => set('Pass')} />
                <ResultButton label="Fail" on={value === 'Fail'} colour="test-fail" onClick={() => set('Fail')} />
                <ResultButton label="Redo" on={value === 'Redo'} colour="test-fail" onClick={() => set('Redo')} />
              </>
            ) : (
              <>
                <ResultButton label="Y" on={value === 'Y'} colour="green" onClick={() => set('Y')} />
                <ResultButton label="N" on={value === 'N'} colour="red" onClick={() => set('N')} />
                <ResultButton label="Absent" on={/^absent$/i.test(value)} colour="red" onClick={() => set('Absent')} />
                <input
                  className="rec-part"
                  type="number"
                  inputMode="decimal"
                  step={0.25}
                  min={0}
                  placeholder="Part"
                  aria-label="Part done"
                  value={part}
                  onChange={(e) => setPart(e.target.value)}
                  onBlur={() => {
                    if (part !== (cell.kind === 'part' ? value : '')) void run(() => saveResult(line.id, week, part, null, who))
                  }}
                />
              </>
            )}
          </div>
        </div>
      )}

      {line.has_done && (
        <div className="formrow">
          <div className="field" style={{ width: 110 }}>
            <label htmlFor="cd-who">{cell.isTest ? 'Tested by' : 'Initials'}</label>
            <input id="cd-who" value={who} maxLength={4} onChange={(e) => setWho(e.target.value.toUpperCase())} />
          </div>
          {cell.isTest && (
            <div className="field" style={{ flex: 1, minWidth: 160 }}>
              <label htmlFor="cd-note">Note (optional)</label>
              <input
                id="cd-note"
                value={note}
                placeholder="e.g. Must redo"
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => {
                  if (value && note !== (cell.result?.note ?? '')) void run(() => saveResult(line.id, week, value, note || null, who))
                }}
              />
            </div>
          )}
        </div>
      )}

      <div className="btns">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  )
}

export function ResultButton({ label, on, colour, onClick }: { label: string; on: boolean; colour: string; onClick: () => void }) {
  return (
    <button type="button" className={`rec-btn ${on ? `is-on c-${colour}` : ''}`} aria-pressed={on} onClick={onClick}>
      {label}
    </button>
  )
}

// ---------------------------------------------------------------------------
// T5: current juz
// ---------------------------------------------------------------------------

export function CurrentJuz({
  sv,
  weeks,
  fromWeek,
  compact,
  onError,
}: {
  sv: StudentView
  weeks: Week[]
  fromWeek: number
  compact?: boolean
  onError: (e: string | null) => void
}) {
  const { saveTargets } = useTerm()
  const juzLine = sv.lines.find((l) => l.type === 'juz')
  const [week, setWeek] = useState(fromWeek)
  const current = sv.juz.get(fromWeek) ?? null

  if (!juzLine) {
    return compact ? null : <p className="field-hint">This student has no Juz line yet. The admin can add one under Lines.</p>
  }

  async function change(juz: number | null) {
    onError(null)
    if (!juzLine) return
    // Set the juz in the chosen week and clear later entries, so it fills forward from there.
    const cells = sv.cells.get(juzLine.id) ?? []
    const items = cells.filter((c) => c.week > week && c.plan).map((c) => ({ week: c.week, text: null as string | null }))
    items.unshift({ week, text: juz ? `Juz ${juz}` : null })
    try {
      await saveTargets(juzLine.id, 'plan', items)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  const select = (
    <select aria-label="Current juz" value={sv.juz.get(week) ?? ''} onChange={(e) => void change(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Not set</option>
      {Array.from({ length: 30 }, (_, i) => 30 - i).map((j) => (
        <option key={j} value={j}>
          Juz {j}
        </option>
      ))}
    </select>
  )

  if (compact) {
    return (
      <label className="juzfield">
        <span>Current juz</span>
        {select}
      </label>
    )
  }

  return (
    <div className="juzbar">
      <div className="juzbar__now">
        <span className="eyebrow">Current juz</span>
        <b className="num">{current ? `Juz ${current}` : 'Not set'}</b>
      </div>
      <div className="formrow">
        <div className="field">
          <label htmlFor="jz-week">Change from week</label>
          <select id="jz-week" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w.week_number} value={w.week_number}>
                Week {w.week_number} · {formatUKDate(w.class_date)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="jz-juz">to</label>
          {select}
        </div>
      </div>
      <p className="field-hint">Every later week shows this juz automatically.</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// T4: schedule a juz test, in one week only
// ---------------------------------------------------------------------------

export function ScheduleTest({
  sv,
  weeks,
  defaultWeek,
  termId,
  onError,
  onDone,
}: {
  sv: StudentView
  weeks: Week[]
  defaultWeek: number
  termId: number
  onError: (e: string | null) => void
  onDone: (msg: string) => void
}) {
  const { session, isAdmin } = useAuth()
  const { saveTargets, reloadTerm } = useTerm()
  const [week, setWeek] = useState(defaultWeek)
  const juz = sv.juz.get(defaultWeek)
  const [text, setText] = useState(juz ? `Juz ${juz} Test` : '')

  const testsLine = sv.lines.find((l) => l.type === 'juz_tests')
  const newHifdh = sv.lines.find((l) => l.type === 'new_hifdh')

  async function schedule() {
    onError(null)
    const t = text.trim()
    if (!isTestText(t)) {
      onError('Write the test as “Juz 29 Test” or “5 Juz Test”.')
      return
    }
    try {
      let line = testsLine
      // A test shares the New Hifdh line only when that week has no pages planned; otherwise it needs its own line.
      const nhCell = newHifdh ? sv.cells.get(newHifdh.id)?.find((c) => c.week === week) : undefined
      if (!line && newHifdh && !nhCell?.plan) line = newHifdh
      if (!line) {
        if (!isAdmin || !session) {
          onError('This week already has New Hifdh pages, so the test needs a “Juz tests” line. Ask the admin to add one.')
          return
        }
        const id = await upsertLine(session.token, {
          id: null,
          termId,
          studentId: sv.student.id,
          label: 'Juz tests',
          type: 'juz_tests',
          hasDone: true,
          doneLabel: 'Test result',
        })
        await reloadTerm()
        await saveTargets(id, 'plan', [{ week, text: t }])
        onDone(`Added a “Juz tests” line and scheduled ${t} for week ${week}.`)
        return
      }
      await saveTargets(line.id, 'plan', [{ week, text: t }])
      onDone(`${t} scheduled for week ${week}.`)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save.')
    }
  }

  return (
    <div className="formrow">
      <div className="field">
        <label htmlFor="ts-week">Week</label>
        <select id="ts-week" value={week} onChange={(e) => setWeek(Number(e.target.value))}>
          {weeks.map((w) => (
            <option key={w.week_number} value={w.week_number} disabled={w.cancelled}>
              Week {w.week_number} · {formatUKDate(w.class_date)}
            </option>
          ))}
        </select>
      </div>
      <div className="field" style={{ flex: 1, minWidth: 160 }}>
        <label htmlFor="ts-text">Test</label>
        <input id="ts-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Juz 29 Test" list="test-options" />
        <datalist id="test-options">
          {Array.from({ length: 30 }, (_, i) => 30 - i).map((j) => (
            <option key={j} value={`Juz ${j} Test`} />
          ))}
          <option value="5 Juz Test" />
        </datalist>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => void schedule()} disabled={!text.trim()}>
        <Icon name="plus" /> Schedule
      </button>
    </div>
  )
}
