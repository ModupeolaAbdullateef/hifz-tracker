import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { PublicTop } from '../../components/PublicLayout'
import { ErrorBanner, LoadingState } from '../../components/LoadingAndEmpty'
import { formatUKDate, todayLondonISO } from '../../lib/dates'
import { friendlySqlError, studentOpen, studentRevision, DEC_SQL, studentPartnerCheck } from '../../hifdh/api'
import StudentTargets from '../../hifdh/StudentTargets'
import { RevisionPortionList } from '../../hifdh/components'
import { RecordGrid } from '../../hifdh/RecordGrid'
import { buildTermView, type StudentView } from '../../hifdh/model'
import { currentWeekNumber, isRevisionLine, type Week } from '../../hifdh/rules'
import type { StudentOpenPayload, TermPayload } from '../../hifdh/types'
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
import { forgetStudent, readPin, rememberStudent } from '../../hifdh/studentSession'
import WeekScreen from '../../hifdh/WeekScreen'
import { overallTarget, targetText, testThisWeek } from '../../hifdh/weekly'

/** S1: a student opens their own record from Student login or their personal link, with their PIN. */
export default function StudentRecord() {
  const { link = '' } = useParams<{ link: string }>()
  const location = useLocation()
  const passed = (location.state as { pin?: string; remember?: boolean } | null) ?? null
  const [pin, setPin] = useState(() => passed?.pin ?? readPin(link))
  const [remember, setRemember] = useState(passed?.remember ?? true)
  const [data, setData] = useState<StudentOpenPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const open = useCallback(
    async (p: string, save: boolean, quiet = false) => {
      if (!quiet) setBusy(true)
      setError(null)
      try {
        const res = await studentOpen(link, p.trim())
        setData(res)
        if (save) rememberStudent(link, p.trim())
        else forgetStudent(link)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not open your record.')
        forgetStudent(link)
      } finally {
        setBusy(false)
      }
    },
    [link],
  )

  useEffect(() => {
    const p = passed?.pin ?? readPin(link)
    if (p) void open(p, passed ? passed.remember !== false : true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link])

  if (!data) {
    return (
      <div className="signin">
        <div className="box">
          {/* Post-live feedback 11: the logo goes home, as on the staff login. */}
          <Link to="/" className="head" title="Home">
            <BrandTile size={56} />
            <div>
              <h1>My Hifdh record</h1>
              <div className="sub">Hifdh Portal · enter your PIN to open it</div>
            </div>
          </Link>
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
                <p className="field-hint">Your teacher sent you this. Ask them if you have lost it.</p>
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
          <p className="foot">
            Only you can see your own record.{' '}
            <Link to="/record" state={{ choose: true }}>
              Student login
            </Link>{' '}
            · <Link to="/">← Home</Link>
          </p>
        </div>
      </div>
    )
  }

  return (
    <RecordView
      data={data}
      link={link}
      pin={pin || readPin(link)}
      onReload={() => open(pin || readPin(link), remember, true)}
      onExit={() => {
        forgetStudent(link)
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

type Tab = 'week' | 'targets' | 'progress' | 'highlights' | 'reminders'

const TABS: [Tab, string][] = [
  ['week', 'Weekly Record'],
  ['targets', 'My targets'],
  ['progress', 'My progress'],
  ['highlights', 'Highlights'],
  ['reminders', 'Reminders'],
]

/** The coming class (or the latest one once the term is over). */
function focusWeek(weeks: Week[], today: string): Week | undefined {
  const nowWeek = currentWeekNumber(weeks, today)
  return weeks.find((w) => w.class_date >= today && !w.cancelled) ?? weeks.find((w) => w.week_number === nowWeek) ?? weeks[0]
}

/** S9: only their own record. Points 56 and 57 (23/12/2026) add Highlights and My targets. */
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
  const [tab, setTab] = useState<Tab>('week')
  const current = views[0]

  return (
    <div className="pub pub--student">
      <PublicTop right={<StudentBar name={data.student.display_name} onExit={onExit} />} />
      <main className="pub-main pub-main--student">
        <div className="st-tabs" role="tablist" aria-label="My record">
          {TABS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>

        {!current ? (
          <Panel title={`Assalamu alaikum ${data.student.display_name}`}>
            <p style={{ margin: 0 }}>You have not been added to a term yet. Your record will appear here once your teacher sets it up.</p>
          </Panel>
        ) : tab === 'week' ? (
          <WeeklyTab
            sv={current.sv}
            payload={current.payload}
            link={link}
            pin={pin}
            today={today}
            onReload={onReload}
            onRecord={() => {
              setTab('progress')
              window.scrollTo(0, 0)
            }}
          />
        ) : tab === 'targets' ? (
          <StudentTargets
            sv={current.sv}
            payload={current.payload}
            week={focusWeek(current.payload.weeks, today) ?? current.payload.weeks[0]}
            link={link}
            pin={pin}
            onReload={onReload}
          />
        ) : tab === 'progress' ? (
          <ProgressTab data={data} views={views} today={today} />
        ) : tab === 'highlights' ? (
          <HighlightsTab data={data} views={views} today={today} />
        ) : (
          <RemindersTab sv={current.sv} payload={current.payload} today={today} />
        )}
      </main>
      <RevisionPortionList />
    </div>
  )
}

function WeeklyTab({
  sv,
  payload,
  link,
  pin,
  today,
  onReload,
  onRecord,
}: {
  sv: StudentView
  payload: TermPayload
  link: string
  pin: string
  today: string
  onReload: () => Promise<void>
  /** Point 43: the full 10 weeks are on My progress, not under "More details". */
  onRecord: () => void
}) {
  const weeks = payload.weeks
  const [weekNo, setWeekNo] = useState(() => focusWeek(weeks, today)?.week_number ?? 1)
  const week = weeks.find((w) => w.week_number === weekNo) ?? weeks[0]
  if (!week) return null

  return (
    <WeekScreen
      sv={sv}
      week={week}
      weeks={weeks}
      mode="student"
      onWeek={setWeekNo}
      onRevision={async (lineId, text) => {
        try {
          await studentRevision(link, pin, lineId, week.week_number, text)
        } catch (e) {
          throw new Error(friendlySqlError(e))
        }
        await onReload()
      }}
      onPartnerCheck={async (iListened, partnerListened) => {
        try {
          await studentPartnerCheck(link, pin, payload.term.id, week.week_number, iListened, partnerListened)
        } catch (e) {
          throw new Error(friendlySqlError(e, DEC_SQL))
        }
        await onReload()
      }}
      onRecord={onRecord}
    />
  )
}

function ProgressTab({
  data,
  views,
  today,
}: {
  data: StudentOpenPayload
  views: { payload: TermPayload; sv: StudentView }[]
  today: string
}) {
  const [termIdx, setTermIdx] = useState(0)
  const { sv, payload } = views[termIdx] ?? views[0]
  const weeks = payload.weeks
  const t = sv.totals
  const juzNow = sv.juz.get(currentWeekNumber(weeks, today))
  const target = overallTarget(sv)

  return (
    <>
      <div className="banner">
        <div style={{ flex: 1, minWidth: 200 }}>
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
          {target && <div className="sub">Target {target}</div>}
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

      <Panel title={`${payload.term.name}: all ${weeks.length} weeks`}>
        <RecordGrid sv={sv} weeks={weeks} currentWeek={termIdx === 0 ? currentWeekNumber(weeks, today) : 0} />
      </Panel>

      <div className="stats" style={{ marginTop: '1rem' }}>
        <Stat value={t.totalMemorised} label="Total memorised (pages)" note={`${Number(sv.student.pages_before ?? 0)} before this term + ${t.pagesDone} this term`} />
        <Stat value={t.expectedByNow} label="Expected by now" />
        <Stat value={t.status ?? '—'} label="Status" tone={t.status === 'Behind' ? 'crit' : t.status ? 'good' : undefined} />
        <Stat
          value={t.attendancePct === null ? '—' : `${t.attendancePct}%`}
          label="Attendance"
          tone={t.attendanceLow ? 'crit' : undefined}
          note={`${t.weeksAbsent} week${t.weeksAbsent === 1 ? '' : 's'} absent`}
        />
      </div>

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

      <StudentNotes sv={sv} weeks={weeks} />
    </>
  )
}

/** Point 56: the summary sections in their own tab: Quran memorisation, targets, milestones and new Hifdh. */
function HighlightsTab({
  data,
  views,
  today,
}: {
  data: StudentOpenPayload
  views: { payload: TermPayload; sv: StudentView }[]
  today: string
}) {
  const { sv, payload } = views[0]
  const weeks = payload.weeks
  const map = data.memorised ?? []
  // Juz passed in a test in any term count on the Quran map.
  const passed = useMemo(() => [...new Set(views.flatMap((v) => passedJuz(v.sv)))].sort((a, b) => a - b), [views])
  const known = useMemo(() => knownPages(map, passed).size, [map, passed])
  return (
    <>
      <div style={{ marginBottom: '1rem' }}>
        <QuranMap map={map} passed={passed} emptyHint="Your teacher has not filled in your Quran map yet. Juz you pass in a test will appear here." />
      </div>
      <div className="grid g2" style={{ alignItems: 'start', marginBottom: '1rem' }}>
        <FinishPlanner known={known > 0 ? known : Math.round(sv.totals.totalMemorised)} fromMap={known > 0} pace={suggestedPace(sv)} />
        <div className="stack">
          <TermRing sv={sv} />
          <Milestones sv={sv} passed={passed} known={known} />
        </div>
      </div>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <WeeklyPagesChart sv={sv} weeks={weeks} currentWeek={currentWeekNumber(weeks, today)} />
        {views.length > 1 && (
          <TermsChart views={views.map((v, i) => ({ name: v.payload.term.name, total: v.sv.totals.totalMemorised, now: i === 0 }))} />
        )}
      </div>
    </>
  )
}

/** S9: a reminder of what to prepare for the coming class. */
function RemindersTab({ sv, payload, today }: { sv: StudentView; payload: TermPayload; today: string }) {
  const week = focusWeek(payload.weeks, today)
  if (!week) return null
  const w = week.week_number
  const juz = sv.juz.get(w)
  const test = testThisWeek(sv, w)
  const items: { label: string; value: string; carried?: string }[] = []
  for (const line of sv.lines) {
    if (line.type === 'juz' || line.type === 'planned_pages' || line.type === 'juz_tests') continue
    const cell = sv.cells.get(line.id)?.find((c) => c.week === w)
    if (cell?.cancelled || cell?.isTest) continue
    const text = targetText(sv, line, cell)
    if (!text) continue
    items.push({
      label: line.label.split(/\s+[-–·]\s+/)[0],
      value: text.replace(/^(Target|This week:)\s*/, ''),
      carried: cell?.carried && cell.plan && cell.plan !== cell.target ? cell.plan : undefined,
    })
  }
  const revisionLine = sv.lines.find((l) => isRevisionLine(l) && l.has_done)

  return (
    <div className="stack">
      <Panel title={`Next class · week ${w}, ${formatUKDate(week.class_date)}`} accent="info">
        {week.cancelled ? (
          <p style={{ margin: 0 }}>No class this week.</p>
        ) : (
          <ul className="st-remind">
            {juz && (
              <li>
                <span>Current juz</span>
                <b>Juz {juz}</b>
              </li>
            )}
            {test && (
              <li className="c-test-due">
                <span>Juz test</span>
                <b>{test.cell.target}</b>
              </li>
            )}
            {items.map((i) => (
              <li key={i.label} className={i.carried ? 'c-amber' : ''}>
                <span>
                  {i.label}
                  {i.carried && <small className="plan-note">Plan: {i.carried}</small>}
                </span>
                <b>{i.value}</b>
              </li>
            ))}
            {items.length === 0 && !test && <li className="muted">No targets set for this week yet.</li>}
          </ul>
        )}
      </Panel>
      <Panel title="Before class">
        <ul className="st-todo">
          <li>
            Revise with your {sv.partners.length > 1 ? 'revision partners' : 'revision partner'}
            {sv.partners.length > 0 ? `: ${sv.partners.join(' & ')}` : ''}.
          </li>
          {revisionLine && <li>Write what you revised in your Weekly Record, under Revision.</li>}
          <li>Prepare your new Hifdh and previous pages to recite in class.</li>
        </ul>
      </Panel>
    </div>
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
