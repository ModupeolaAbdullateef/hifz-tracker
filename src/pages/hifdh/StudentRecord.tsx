import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PublicTop } from '../../components/PublicLayout'
import { ErrorBanner, LoadingState } from '../../components/LoadingAndEmpty'
import { formatUKDate, todayLondonISO } from '../../lib/dates'
import { studentOpen, studentSelfCheck } from '../../hifdh/api'
import { colourClass, ColourLegend, RevisionPortionList, StudentSheet } from '../../hifdh/components'
import { buildTermView, selfCheckKey, type StudentView } from '../../hifdh/model'
import { currentWeekNumber, isRevisionLine, type Week } from '../../hifdh/rules'
import type { StudentOpenPayload } from '../../hifdh/types'
import { BrandTile, Icon, initialsOf, Panel, Stat } from '../../ui'
import {
  FinishPlanner,
  Milestones,
  QuranMap,
  StudentNotes,
  TermRing,
  WeeklyPagesChart,
  passedJuz,
  suggestedPace,
} from '../../hifdh/StudentExtras'
import { knownPages } from '../../hifdh/quran'

const pinKey = (link: string) => `hifdh_pin_${link}`

function readPin(link: string): string {
  try {
    return localStorage.getItem(pinKey(link)) ?? ''
  } catch {
    return ''
  }
}

/** S1: a student opens their own record from their personal link and PIN. */
export default function StudentRecord() {
  const { link = '' } = useParams<{ link: string }>()
  const [pin, setPin] = useState(() => readPin(link))
  const [remember, setRemember] = useState(true)
  const [data, setData] = useState<StudentOpenPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const open = useCallback(
    async (p: string, save: boolean) => {
      setBusy(true)
      setError(null)
      try {
        const res = await studentOpen(link, p.trim())
        setData(res)
        try {
          if (save) localStorage.setItem(pinKey(link), p.trim())
          else localStorage.removeItem(pinKey(link))
        } catch {
          // storage unavailable: just don't remember
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not open your record.')
        try {
          localStorage.removeItem(pinKey(link))
        } catch {
          // ignore
        }
      } finally {
        setBusy(false)
      }
    },
    [link],
  )

  useEffect(() => {
    const saved = readPin(link)
    if (saved) void open(saved, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link])

  if (!data) {
    return (
      <div className="signin">
        <div className="box">
          <div className="head">
            <BrandTile size={56} />
            <div>
              <h1>My Hifdh record</h1>
              <div className="sub">Hifdh Portal · enter your PIN to open it</div>
            </div>
          </div>
          {busy && !error ? (
            <LoadingState text="Opening your record…" />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void open(pin, remember)
              }}
            >
              <div className="field">
                <label htmlFor="pin">Your 4-digit PIN</label>
                <input
                  id="pin"
                  className="pin-input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  required
                  autoFocus
                />
                <p className="field-hint">Your teacher sent you this with your link. Ask them if you have lost it.</p>
              </div>
              <label className="tick-box" style={{ marginBottom: 12 }}>
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                <span>Remember on this phone</span>
              </label>
              {error && <ErrorBanner text={error} />}
              <button type="submit" className="btn btn-primary btn-block" disabled={busy || pin.length < 4}>
                {busy ? 'Opening…' : 'Open my record'}
              </button>
            </form>
          )}
          <p className="foot">Only you can see your own record.</p>
        </div>
      </div>
    )
  }

  return (
    <RecordView
      data={data}
      link={link}
      pin={pin || readPin(link)}
      onReload={() => open(pin || readPin(link), true)}
      onExit={() => {
        try {
          localStorage.removeItem(pinKey(link))
        } catch {
          // ignore
        }
        setData(null)
        setPin('')
      }}
    />
  )
}

function StudentBar({ name, onExit }: { name: string; onExit: () => void }) {
  return (
    <div className="pub-nav" style={{ alignItems: 'center', gap: '.5rem' }}>
      <span className="avatar" aria-hidden="true">
        {initialsOf(name)}
      </span>
      <button type="button" className="btn btn-onbrand btn-sm" onClick={onExit}>
        <Icon name="out" /> Log out
      </button>
    </div>
  )
}

function RecordView({
  data,
  link,
  pin,
  onReload,
  onExit,
}: {
  data: StudentOpenPayload
  link: string
  pin: string
  onReload: () => Promise<void>
  onExit: () => void
}) {
  const today = todayLondonISO()
  const views = useMemo(
    () => data.terms.map((t) => ({ payload: t, sv: buildTermView(t, today).students[0] })).filter((v) => v.sv),
    [data, today],
  )
  const [termIdx, setTermIdx] = useState(0)
  const current = views[termIdx]
  const map = data.memorised ?? []
  // Juz passed in a test in any term count on the Quran map.
  const passed = useMemo(() => [...new Set(views.flatMap((v) => passedJuz(v.sv)))].sort((a, b) => a - b), [views])
  const known = useMemo(() => knownPages(map, passed).size, [map, passed])

  if (!current) {
    return (
      <div className="pub">
        <PublicTop right={<StudentBar name={data.student.display_name} onExit={onExit} />} />
        <main className="pub-main pub-main--narrow">
          <Panel title={`Assalamu alaikum ${data.student.display_name}`}>
            <p style={{ margin: 0 }}>You have not been added to a term yet. Your record will appear here once your teacher sets it up.</p>
          </Panel>
        </main>
      </div>
    )
  }

  const { sv, payload } = current
  const weeks = payload.weeks
  const nowWeek = currentWeekNumber(weeks, today)
  // Before class: show the coming class's targets; after it: the next one.
  const focus = weeks.find((w) => w.class_date >= today && !w.cancelled) ?? weeks.find((w) => w.week_number === nowWeek) ?? weeks[0]
  const juzNow = focus ? sv.juz.get(focus.week_number) : null
  const t = sv.totals

  return (
    <div className="pub">
      <PublicTop right={<StudentBar name={data.student.display_name} onExit={onExit} />} />
      <main className="pub-main">
        <div className="banner">
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="eyebrow" style={{ color: 'var(--on-brand-muted)' }}>
              {[data.student.group, payload.term.name].filter(Boolean).join(' · ')}
            </div>
            <h1>{data.student.display_name}</h1>
            <div className="sub">
              {sv.partners.length === 0
                ? 'Revision partner: not paired yet'
                : `${sv.partners.length === 1 ? 'Revision partner' : 'Revision partners'}: ${sv.partners.join(' & ')}`}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="eyebrow" style={{ color: 'var(--on-brand-muted)' }}>
              Current juz
            </div>
            <div className="hltext num" style={{ fontSize: '1.8rem', lineHeight: 1.1 }}>
              {juzNow ? `Juz ${juzNow}` : '—'}
            </div>
          </div>
        </div>

        {views.length > 1 && (
          <div className="chips" style={{ marginBottom: '1rem' }} role="group" aria-label="Term">
            {views.map((v, i) => (
              <button key={v.payload.term.id} type="button" className="chip" aria-pressed={termIdx === i} onClick={() => setTermIdx(i)}>
                {v.payload.term.name}
                {i === 0 ? ' (current)' : ''}
              </button>
            ))}
          </div>
        )}

        <div className="stats">
          <Stat value={t.totalMemorised} label="Total memorised (pages)" />
          <Stat value={t.expectedByNow} label="Expected by now" />
          <Stat value={t.status ?? '—'} label="Status" tone={t.status === 'Behind' ? 'crit' : t.status ? 'good' : undefined} />
          <Stat
            value={t.attendancePct === null ? '—' : `${t.attendancePct}%`}
            label="Attendance"
            tone={t.attendanceLow ? 'crit' : undefined}
            note={`${t.weeksAbsent} week${t.weeksAbsent === 1 ? '' : 's'} absent`}
          />
        </div>

        <div className="grid g2" style={{ alignItems: 'start', marginBottom: '1rem' }}>
          {termIdx === 0 && focus ? (
            <ThisWeekCard sv={sv} week={focus} link={link} pin={pin} onChanged={onReload} />
          ) : (
            <Panel title="Earlier term">
              <p className="muted" style={{ margin: 0 }}>
                Looking back at {payload.term.name}.
              </p>
            </Panel>
          )}
          <StudentNotes sv={sv} weeks={weeks} />
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <QuranMap
            map={map}
            passed={passed}
            emptyHint="Your teacher has not filled in your Quran map yet. Juz you pass in a test will appear here."
          />
        </div>

        <div className="grid g2" style={{ alignItems: 'start', marginBottom: '1rem' }}>
          <FinishPlanner
            known={known > 0 ? known : Math.round(t.totalMemorised)}
            fromMap={known > 0}
            pace={suggestedPace(views[0].sv)}
          />
          <div className="stack">
            <TermRing sv={sv} />
            <Milestones sv={sv} passed={passed} known={known} />
          </div>
        </div>

        <div className="grid g2" style={{ alignItems: 'start', marginBottom: '1rem' }}>
          <WeeklyPagesChart sv={sv} weeks={weeks} currentWeek={nowWeek} />
          <div className="stack">
            <Panel title={sv.partners.length > 1 ? 'Revision partners' : 'Revision partner'}>
              {sv.partners.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>
                  Not paired yet.
                </p>
              ) : (
                <div className="stack" style={{ gap: '.6rem' }}>
                  {sv.partners.map((p) => (
                    <div className="partner-box" key={p}>
                      <span className="avatar">{initialsOf(p)}</span>
                      <b>{p}</b>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            {views.length > 1 && (
              <TermsChart views={views.map((v, i) => ({ name: v.payload.term.name, total: v.sv.totals.totalMemorised, now: i === termIdx }))} />
            )}
          </div>
        </div>

        <Panel title="My 10 weeks">
          <StudentSheet sv={sv} weeks={weeks} currentWeek={nowWeek} />
          <ColourLegend />
        </Panel>
      </main>
      <RevisionPortionList />
    </div>
  )
}

/** S2 (and S7): this week's targets first, with carried targets highlighted. */
function ThisWeekCard({
  sv,
  week,
  link,
  pin,
  onChanged,
}: {
  sv: StudentView
  week: Week
  link: string
  pin: string
  onChanged: () => Promise<void>
}) {
  const [error, setError] = useState<string | null>(null)
  const items = sv.lines
    .filter((l) => l.type !== 'juz')
    .map((line) => ({ line, cell: sv.cells.get(line.id)?.find((c) => c.week === week.week_number) }))
    .filter((x) => x.cell && x.cell.target && !x.cell.cancelled)

  return (
    <Panel title={`This week · week ${week.week_number}, ${formatUKDate(week.class_date)}`} accent="info">
      <div className="st-week">
        {sv.juz.get(week.week_number) && (
          <div className="st-week__item">
            <span className="st-week__label">Current juz</span>
            <strong>Juz {sv.juz.get(week.week_number)}</strong>
          </div>
        )}
        {items.length === 0 && <p className="muted">No targets set for this week yet.</p>}
        {items.map(({ line, cell }) => {
          const c = cell!
          const revision = isRevisionLine(line)
          const checked = sv.selfChecked.has(selfCheckKey(line.id, week.week_number))
          return (
            <div key={line.id} className={`st-week__item ${c.carried || c.isTest ? colourClass(c.targetColour) : ''}`}>
              <div>
                <span className="st-week__label">{c.isTest ? 'Juz test due' : revision ? `${line.label}: revise` : line.label}</span>
                {c.carried && c.plan && c.plan !== c.target && <div className="plan-note">Plan: {c.plan}</div>}
                {revision && line.has_done && !c.result && (
                  <label className="tick-box" style={{ marginTop: 6, minHeight: 36 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={async (e) => {
                        setError(null)
                        try {
                          await studentSelfCheck(link, pin, line.id, week.week_number, e.target.checked)
                          await onChanged()
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Could not save.')
                        }
                      }}
                    />
                    <span>I revised this with my partner</span>
                  </label>
                )}
              </div>
              <strong>{c.target}</strong>
            </div>
          )
        })}
      </div>
      <p className="field-hint" style={{ marginTop: 8 }}>
        Ticking “I revised” lets your teacher know. Your teacher still marks it in class.
      </p>
      {error && <ErrorBanner text={error} />}
    </Panel>
  )
}

/** Stage 3: progress across terms. */
function TermsChart({ views }: { views: { name: string; total: number; now: boolean }[] }) {
  const data = [...views].reverse()
  const max = Math.max(1, ...data.map((d) => d.total))
  return (
    <Panel title="How far I have come">
      <div className="termchart" role="img" aria-label="Total pages memorised in each term">
        {data.map((d) => (
          <div className={`hbar ${d.now ? 'now' : ''}`} key={d.name}>
            <span>{d.name}</span>
            <span className="track">
              <i style={{ width: `${(d.total / max) * 100}%` }} />
            </span>
            <b className="num">{d.total}</b>
          </div>
        ))}
      </div>
      <p className="field-hint">Total pages memorised in each term.</p>
    </Panel>
  )
}
