import { useMemo, useState } from 'react'
import { formatUKDate } from '../lib/dates'
import { Dialog, Icon, Panel } from '../ui'
import type { StudentView } from './model'
import {
  TOTAL_JUZ,
  TOTAL_PAGES,
  juzInTest,
  juzOfPage,
  juzPageRange,
  juzProgress,
  knownPages,
  pageRange,
  shadeLevel,
  surahsInJuz,
} from './quran'
import { parsePages, type Week } from './rules'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Juz the student has passed a test on this term ("Juz 5 Test" with Pass). */
export function passedJuz(sv: StudentView): number[] {
  const out = new Set<number>()
  for (const cells of sv.cells.values()) {
    for (const c of cells) if (c.isTest && c.kind === 'pass') for (const j of juzInTest(c.target ?? c.plan)) out.add(j)
  }
  return [...out].sort((a, b) => a - b)
}

/** Pages a week the student is aiming for: their Planned pages, else what they have actually done. */
export function suggestedPace(sv: StudentView): number | null {
  const planned: number[] = []
  for (const line of sv.lines.filter((l) => l.type === 'planned_pages')) {
    for (const c of sv.cells.get(line.id) ?? []) {
      const n = parsePages(c.plan)
      if (n !== null && n > 0) planned.push(n)
    }
  }
  if (planned.length) return round1(planned.reduce((a, b) => a + b, 0) / planned.length)
  const attended = sv.totals.classesAttended
  if (attended > 0 && sv.totals.pagesDone > 0) return round1(sv.totals.pagesDone / attended)
  return null
}

function round1(n: number) {
  return Math.round(n * 10) / 10
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

// ---------------------------------------------------------------------------
// Ring
// ---------------------------------------------------------------------------

export function Ring({ value, target, label, size = 150 }: { value: number; target: number; label: string; size?: number }) {
  const stroke = 14
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = target > 0 ? Math.min(1, value / target) : 0
  return (
    <div className="ring">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${value} of ${target}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--hl)"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-c">
        <b className="num">
          {value}
          <small>/{target}</small>
        </b>
        <span>{label}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Quran map (the image: ring + juz tiles, Whole / By juz)
// ---------------------------------------------------------------------------

export function QuranMap({
  map,
  passed,
  extra,
  emptyHint,
}: {
  map: number[]
  passed: number[]
  extra?: React.ReactNode
  emptyHint?: React.ReactNode
}) {
  const [view, setView] = useState<'juz' | 'whole'>('juz')
  const known = useMemo(() => knownPages(map, passed), [map, passed])
  const progress = juzProgress(known)
  const juzDone = progress.filter((j) => j.pct === 100).length
  const pct = Math.round((known.size / TOTAL_PAGES) * 1000) / 10

  return (
    <Panel
      className="qmap"
      title={
        <>
          Quran memorisation
          <small className="qmap-sub">
            {known.size} of {TOTAL_PAGES} pages · {pct}%
          </small>
        </>
      }
      extra={
        <div className="flex gap-2" style={{ alignItems: 'center' }}>
          <div className="viewtoggle" role="group" aria-label="Map view">
            <button type="button" aria-pressed={view === 'whole'} onClick={() => setView('whole')}>
              Whole
            </button>
            <button type="button" aria-pressed={view === 'juz'} onClick={() => setView('juz')}>
              By juz
            </button>
          </div>
          {extra}
        </div>
      }
    >
      <div className="qmap-body">
        <div className="qmap-ring">
          {view === 'juz' ? (
            <Ring value={juzDone} target={TOTAL_JUZ} label="Juz complete" />
          ) : (
            <Ring value={known.size} target={TOTAL_PAGES} label="Pages" />
          )}
          {passed.length > 0 && (
            <p className="field-hint" style={{ textAlign: 'center', margin: '.5rem 0 0' }}>
              Includes juz passed in a test: {passed.join(', ')}
            </p>
          )}
        </div>
        {view === 'juz' ? (
          <ul className="juz-grid" aria-label="Memorisation by juz">
            {progress.map((j) => (
              <li key={j.juz} className={`juz-tile shade-${shadeLevel(j.pct)}`} title={`Juz ${j.juz}: ${j.done} of ${j.total} pages`}>
                <b>{j.juz}</b>
                <span>{j.pct === 100 ? '✓' : `${j.pct}%`}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="page-map" aria-label="Memorisation page by page">
            {progress.map((j) => {
              const [start, end] = juzPageRange(j.juz)
              return (
                <div className="page-map__row" key={j.juz}>
                  <span className="page-map__label num">{j.juz}</span>
                  <div className="page-map__cells">
                    {pageRange(start, end).map((p) => (
                      <span key={p} className={known.has(p) ? 'is-done' : ''} title={`Page ${p}`} />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
      {known.size === 0 && emptyHint && <p className="field-hint" style={{ marginBottom: 0 }}>{emptyHint}</p>}
    </Panel>
  )
}

/** Staff: mark the pages a student has memorised (whole juz, surahs or single pages). */
export function QuranMapEditor({
  name,
  initial,
  onSave,
  onClose,
}: {
  name: string
  initial: number[]
  onSave: (pages: number[]) => Promise<void>
  onClose: () => void
}) {
  const [pages, setPages] = useState<Set<number>>(() => new Set(initial))
  const [openJuz, setOpenJuz] = useState<number>(() => (initial.length ? juzOfPage(Math.max(...initial)) : 30))
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const progress = juzProgress(pages)

  function setMany(list: number[], on: boolean) {
    setPages((prev) => {
      const next = new Set(prev)
      for (const p of list) {
        if (on) next.add(p)
        else next.delete(p)
      }
      return next
    })
  }

  function applyRange(on: boolean) {
    const a = Number(from || to)
    const b = Number(to || from)
    if (!a || a < 1 || b > TOTAL_PAGES || a > b) {
      setError(`Enter pages between 1 and ${TOTAL_PAGES}, with “from” before “to”.`)
      return
    }
    setError(null)
    setMany(pageRange(a, b), on)
    setFrom('')
    setTo('')
  }

  const [start, end] = juzPageRange(openJuz)

  return (
    <Dialog title={`${name}: Quran map`} onClose={onClose} wide>
      <p className="field-hint" style={{ marginTop: 0 }}>
        Mark every page they know, from the 604-page mushaf. Juz they pass in a test are added on their record automatically.{' '}
        <b>{plural(pages.size, 'page')}</b> marked.
      </p>

      <div className="formrow">
        <div className="field">
          <label htmlFor="qm-from">From page</label>
          <input id="qm-from" type="number" inputMode="numeric" min={1} max={TOTAL_PAGES} value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 90 }} />
        </div>
        <div className="field">
          <label htmlFor="qm-to">To page</label>
          <input id="qm-to" type="number" inputMode="numeric" min={1} max={TOTAL_PAGES} value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 90 }} />
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyRange(true)}>
          Add pages
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyRange(false)}>
          Remove
        </button>
      </div>

      <ul className="juz-grid juz-grid--pick" aria-label="Choose a juz">
        {progress.map((j) => (
          <li key={j.juz}>
            <button
              type="button"
              className={`juz-tile shade-${shadeLevel(j.pct)}`}
              aria-pressed={openJuz === j.juz}
              onClick={() => setOpenJuz(j.juz)}
            >
              <b>{j.juz}</b>
              <span>{j.pct === 100 ? '✓' : `${j.pct}%`}</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="juz-detail">
        <div className="flex-between flex-wrap gap-2">
          <strong>
            Juz {openJuz} · pages {start}–{end}
          </strong>
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMany(pageRange(start, end), true)}>
              Whole juz
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMany(pageRange(start, end), false)}>
              Clear juz
            </button>
          </div>
        </div>
        <div className="surah-checks">
          {surahsInJuz(openJuz).map((s) => {
            const sp = pageRange(Math.max(s.startPage, start), Math.min(s.endPage, end))
            const all = sp.every((p) => pages.has(p))
            return (
              <label key={s.number} className="tick-box">
                <input type="checkbox" checked={all} onChange={(e) => setMany(sp, e.target.checked)} />
                <span>
                  {s.number}. {s.name}{' '}
                  <span className="muted">
                    (p{sp[0]}
                    {sp.length > 1 ? `–${sp[sp.length - 1]}` : ''})
                  </span>
                </span>
              </label>
            )
          })}
        </div>
        <div className="page-chips" aria-label={`Pages in juz ${openJuz}`}>
          {pageRange(start, end).map((p) => (
            <button key={p} type="button" className="page-chip num" aria-pressed={pages.has(p)} onClick={() => setMany([p], !pages.has(p))}>
              {p}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="field-error">{error}</p>}
      <div className="flex gap-2" style={{ marginTop: '1rem' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await onSave([...pages].sort((a, b) => a - b))
              onClose()
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not save.')
              setBusy(false)
            }
          }}
        >
          {busy ? 'Saving…' : 'Save map'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Finish the Quran: how long at N pages a week
// ---------------------------------------------------------------------------

/** Post-live feedback 3: how often the student memorises, as times a week. */
const HOW_OFTEN = [
  { perWeek: 7, label: 'Each day', each: 'each day' },
  { perWeek: 5, label: '5 days a week', each: 'a day, 5 days a week' },
  { perWeek: 1, label: 'Weekly', each: 'a week' },
]

export function finishEstimate(remaining: number, pace: number, weeksPerYear: number, from: Date) {
  const weeks = Math.ceil(remaining / pace)
  const totalMonths = Math.max(1, Math.ceil((weeks / weeksPerYear) * 12))
  const years = Math.floor(totalMonths / 12)
  const months = totalMonths % 12
  const date = new Date(from.getFullYear(), from.getMonth() + totalMonths, 1)
  return { weeks, years, months, date }
}

export function FinishPlanner({ known, pace: suggested, fromMap }: { known: number; pace: number | null; fromMap: boolean }) {
  const start = suggested ?? 2
  const [paceText, setPaceText] = useState(String(start))
  const [perWeek, setPerWeek] = useState(1)
  const often = HOW_OFTEN.find((o) => o.perWeek === perWeek) ?? HOW_OFTEN[2]
  const pace = Number(paceText)
  const valid = Number.isFinite(pace) && pace > 0 && pace <= 604
  const remaining = Math.max(0, Math.round((TOTAL_PAGES - known) * 10) / 10)
  const est = valid && remaining > 0 ? finishEstimate(remaining, pace * perWeek, 52, new Date()) : null
  const span =
    est && (est.years || est.months)
      ? [est.years ? plural(est.years, 'year') : '', est.months ? plural(est.months, 'month') : ''].filter(Boolean).join(' and ')
      : 'under a month'

  return (
    <Panel title="Finish the Quran" accent="info">
      {remaining === 0 ? (
        <p style={{ margin: 0 }}>
          <b>Masha’Allah!</b> Your map shows the whole Quran memorised.
        </p>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            You know about <b className="num">{known}</b> of {TOTAL_PAGES} pages{fromMap ? '' : ' (from your record)'}, so{' '}
            <b className="num">{remaining}</b> pages to go.
          </p>
          <div className="formrow" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="fp-pace">Pages each time</label>
              <input
                id="fp-pace"
                type="number"
                inputMode="decimal"
                min={0.25}
                max={604}
                step={0.25}
                value={paceText}
                onChange={(e) => setPaceText(e.target.value)}
                style={{ width: 100 }}
              />
            </div>
            <div className="field" style={{ marginBottom: 0, flex: 1, minWidth: 180 }}>
              <label htmlFor="fp-weeks">How often</label>
              <select id="fp-weeks" value={perWeek} onChange={(e) => setPerWeek(Number(e.target.value))}>
                {HOW_OFTEN.map((o) => (
                  <option key={o.perWeek} value={o.perWeek}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="chips" style={{ margin: '.6rem 0' }} role="group" aria-label="Try a pace">
            {[1, 2, 2.5, 3, 5, 10].map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={pace === n} onClick={() => setPaceText(String(n))}>
                {n} {n === 1 ? 'page' : 'pages'}
              </button>
            ))}
            {suggested !== null && ![1, 2, 2.5, 3, 5, 10].includes(suggested) && (
              <button
                type="button"
                className="chip"
                aria-pressed={pace === suggested && perWeek === 1}
                onClick={() => {
                  setPaceText(String(suggested))
                  setPerWeek(1)
                }}
              >
                My pace ({suggested})
              </button>
            )}
          </div>
          {!valid ? (
            <p className="field-error">Enter how many pages each time, for example 2.5.</p>
          ) : (
            est && (
              <div className="finish">
                <Icon name="flag" />
                <div>
                  <span className="finish-l">
                    At {pace} {pace === 1 ? 'page' : 'pages'} {often.each} you would finish in about
                  </span>
                  <b className="finish-v">{span}</b>
                  <span className="finish-l">
                    around {est.date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} · {plural(est.weeks, 'week')} of memorising
                  </span>
                </div>
              </div>
            )
          )}
          <p className="field-hint" style={{ marginBottom: 0 }}>
            {suggested !== null ? `Your planned pace is ${suggested} pages a week. ` : ''}Change the number to see how long it would take.
            Revision and tests take time too, so treat this as a guide.
          </p>
        </>
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// Pages per week chart, term ring and milestones
// ---------------------------------------------------------------------------

/** New Hifdh pages done in each week of the term. */
export function pagesByWeek(sv: StudentView, weeks: Week[]): { week: number; pages: number; absent: boolean }[] {
  const nh = sv.lines.filter((l) => l.type === 'new_hifdh')
  return weeks
    .filter((w) => !w.cancelled)
    .map((w) => {
      let pages = 0
      for (const line of nh) {
        const c = sv.cells.get(line.id)?.find((x) => x.week === w.week_number)
        if (!c) continue
        if (c.kind === 'Y') pages += parsePages(c.target) ?? 0
        else if (c.kind === 'part') pages += Number(c.result?.value ?? 0)
      }
      return { week: w.week_number, pages: round1(pages), absent: sv.absentWeeks.has(w.week_number) }
    })
}

export function WeeklyPagesChart({ sv, weeks, currentWeek }: { sv: StudentView; weeks: Week[]; currentWeek: number }) {
  const data = pagesByWeek(sv, weeks)
  const max = Math.max(1, ...data.map((d) => d.pages))
  return (
    <Panel title="New Hifdh each week" extra={<span className="muted num">{sv.totals.pagesDone} pages this term</span>}>
      <div className="wchart" role="img" aria-label="Pages of New Hifdh each week">
        {data.map((d) => (
          <div key={d.week} className={`wchart-col ${d.week === currentWeek ? 'now' : ''}`}>
            <span className="wchart-v num">{d.absent ? 'A' : d.pages || ''}</span>
            <span className="wchart-bar">
              <i style={{ height: `${(d.pages / max) * 100}%` }} />
            </span>
            <span className="wchart-l">W{d.week}</span>
          </div>
        ))}
      </div>
      <p className="field-hint" style={{ marginBottom: 0 }}>
        A = absent that week.
      </p>
    </Panel>
  )
}

export function TermRing({ sv }: { sv: StudentView }) {
  const t = sv.totals
  if (!t.totalProjected) return null
  return (
    <Panel title="This term’s target">
      <div style={{ display: 'grid', placeItems: 'center' }}>
        <Ring value={t.totalMemorised} target={t.totalProjected} label="Pages, all terms" />
      </div>
      <p className="field-hint" style={{ textAlign: 'center', marginBottom: 0 }}>
        Includes {Number(sv.student.pages_before ?? 0)} pages from before this term. Expected by now: {t.expectedByNow} pages
      </p>
    </Panel>
  )
}

export function Milestones({ sv, passed, known }: { sv: StudentView; passed: number[]; known: number }) {
  const t = sv.totals
  const items: { label: string; got: boolean }[] = [
    { label: 'First week recorded', got: t.classesAttended > 0 },
    { label: 'Full attendance so far', got: t.classesPassed > 0 && t.weeksAbsent === 0 },
    { label: '5 pages this term', got: t.pagesDone >= 5 },
    { label: '10 pages this term', got: t.pagesDone >= 10 },
    { label: '20 pages this term', got: t.pagesDone >= 20 },
    { label: 'On track', got: t.status === 'On track' },
    { label: passed.length ? `Juz test passed (${passed.join(', ')})` : 'Juz test passed', got: passed.length > 0 },
    { label: 'One juz memorised', got: known >= 20 },
    { label: '5 juz memorised', got: known >= 100 },
  ]
  return (
    <Panel title="Milestones" count={`${items.filter((i) => i.got).length}/${items.length}`}>
      <ul className="badges">
        {items.map((i) => (
          <li key={i.label} className={i.got ? 'got' : ''}>
            <Icon name={i.got ? 'star' : 'check'} />
            {i.label}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// Notes for the student: shared notes plus notes left on a week
// ---------------------------------------------------------------------------

export function StudentNotes({ sv, weeks }: { sv: StudentView; weeks: Week[] }) {
  const dateOf = new Map(weeks.map((w) => [w.week_number, w.class_date]))
  const weekNotes: { key: string; week: number; line: string; text: string; by: string | null }[] = []
  for (const line of sv.lines) {
    for (const c of sv.cells.get(line.id) ?? []) {
      if (c.result?.note?.trim()) weekNotes.push({ key: `${line.id}:${c.week}`, week: c.week, line: line.label, text: c.result.note, by: c.result.initials })
    }
  }
  for (const [week, n] of sv.weekNotes) weekNotes.push({ key: `wn:${week}`, week, line: 'Teacher notes', text: n.text, by: n.author })
  weekNotes.sort((a, b) => b.week - a.week)
  const total = sv.notes.length + weekNotes.length

  return (
    <Panel title="Notes from your teacher" count={total}>
      {total === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          No notes yet. When your teacher writes a note, it appears here.
        </p>
      ) : (
        <ul className="note-list" style={{ margin: 0 }}>
          {sv.notes.map((n, i) => (
            <li key={n.id} className="note">
              <div className="note__head">
                <strong>{n.author}</strong>
                <span className="muted">{new Date(n.created_at).toLocaleDateString('en-GB')}</span>
                {i === 0 && <span className="pill pill-good">Latest</span>}
              </div>
              <p className="note__text" style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {n.text}
              </p>
            </li>
          ))}
          {weekNotes.map((n) => (
            <li key={n.key} className="note">
              <div className="note__head">
                <strong>Week {n.week}</strong>
                <span className="muted">
                  {dateOf.get(n.week) ? formatUKDate(dateOf.get(n.week)!) : ''} · {n.line}
                </span>
                {n.by && <span className="muted">{n.by}</span>}
              </div>
              <p className="note__text" style={{ margin: 0 }}>
                {n.text}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
