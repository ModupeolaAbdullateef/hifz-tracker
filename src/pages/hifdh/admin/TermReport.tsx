import { useEffect, useMemo, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { EmptyState, ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { DEC_SQL, friendlySqlError, getReport, saveReport } from '../../../hifdh/api'
import { useTerm } from '../../../hifdh/TermContext'
import { downloadWord, REPORT_FIELDS, reportBlocks, reportFigures } from '../../../hifdh/termReport'
import type { ReportBody } from '../../../hifdh/types'
import { Icon } from '../../../ui'

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Point 58: a report for the class and term chosen at the top, with Print / PDF and Word. */
export default function TermReport() {
  const { session } = useAuth()
  const { view, term, group, boot } = useTerm()
  const [body, setBody] = useState<ReportBody>({})
  const [carried, setCarried] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [includeLeft, setIncludeLeft] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const termId = term?.id

  useEffect(() => {
    if (!session || !termId) return
    let alive = true
    setLoaded(false)
    setDirty(false)
    setError(null)
    setMessage(null)
    getReport(session.token, termId)
      .then((r) => {
        if (!alive) return
        // The number of teachers belongs to one term, so it is never carried over.
        const { staff: _staff, ...previous } = r.previous ?? {}
        setBody(r.body ?? previous)
        setCarried(!r.body && !!r.previous)
        setLoaded(true)
      })
      .catch((e) => {
        if (!alive) return
        setBody({})
        setCarried(false)
        setError(friendlySqlError(e, DEC_SQL))
      })
    return () => {
      alive = false
    }
  }, [session, termId])

  const figures = useMemo(() => (view ? reportFigures(view, includeLeft) : null), [view, includeLeft])
  if (!view || !term || !group || !figures) return <EmptyState text="No term selected." />

  const teachers = (boot?.teachers ?? []).filter((t) => t.active && (t.group_ids ?? [t.group_id]).includes(group.id)).length
  const staff = body.staff?.trim() && Number.isFinite(Number(body.staff)) ? Number(body.staff) : teachers
  const blocks = reportBlocks(figures, body, staff, longDate)
  const title = `Hifdh Course Report (${group.name})`
  const sub = term.name
  const set = (key: string, value: string) => {
    setBody((b) => ({ ...b, [key]: value }))
    setDirty(true)
    setMessage(null)
  }

  async function run(fn: () => Promise<void>) {
    setError(null)
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setError(friendlySqlError(e, DEC_SQL))
    }
  }

  return (
    <AdminGuard>
      <div className="report-page">
        <div className="card no-print">
          <h2 className="mt-0">Written parts</h2>
          <p className="field-hint">
            {carried
              ? 'Carried over from the last report. Please check the wording still fits this term, then save.'
              : 'The next report for this class will start from what you write here.'}{' '}
            Start a line with “-” for a bullet point. Boxes left empty are not shown in the report.
          </p>
          {REPORT_FIELDS.map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={`rp-${f.key}`}>{f.label}</label>
              {f.short ? (
                <input id={`rp-${f.key}`} value={body[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
              ) : (
                <textarea id={`rp-${f.key}`} rows={4} value={body[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} />
              )}
            </div>
          ))}
          <div className="field">
            <label htmlFor="rp-staff">Teachers and assistants this term</label>
            <input id="rp-staff" inputMode="numeric" value={body.staff ?? ''} placeholder={String(teachers)} onChange={(e) => set('staff', e.target.value)} />
            <p className="field-hint">Leave empty to use the {teachers} on the Teachers page now. Change it if this term was different.</p>
          </div>
          <label className="tick-box">
            <input type="checkbox" checked={includeLeft} onChange={(e) => setIncludeLeft(e.target.checked)} />
            <span>Count students marked left</span>
          </label>
          {error && <ErrorBanner text={error} />}
          {message && <SuccessBanner text={message} />}
          <div className="flex gap-2 flex-wrap" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!loaded || (!dirty && !carried)}
              onClick={() =>
                run(async () => {
                  await saveReport(session!.token, term.id, body)
                  setDirty(false)
                  setCarried(false)
                  setMessage('Report saved.')
                })
              }
            >
              Save wording
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
              <Icon name="print" /> Print / PDF
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => run(() => downloadWord(title, sub, blocks, `${group.name} report - ${term.name}.docx`.replace(/[\\/:*?"<>|]+/g, '-')))}
            >
              <Icon name="download" /> Word
            </button>
          </div>
        </div>

        <article className="card report">
          <h1>{title}</h1>
          <p className="muted">{sub}</p>
          {blocks.map((b, i) =>
            b.kind === 'heading' ? (
              <h2 key={i}>{b.text}</h2>
            ) : b.kind === 'fact' ? (
              <p key={i} className="report__fact">
                <b>{b.label}:</b> {b.text}
              </p>
            ) : (
              <p key={i} className={b.kind === 'bullet' ? 'report__bullet' : undefined}>
                {b.text}
              </p>
            ),
          )}
          <p className="field-hint no-print">
            Only pages memorised during {term.name} are counted. One juz is counted as 20 pages.
          </p>
        </article>
      </div>
    </AdminGuard>
  )
}
