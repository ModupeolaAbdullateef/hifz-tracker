// TEMPORARY: per-page review feedback. Since 09/12/2026 anyone can send it
// (staff, students, visitors; supabase/page-feedback-open.sql); only staff
// read it and only the admin deletes it. To remove, delete this
// file and src/styles/page-feedback.css, drop <PageFeedback /> from App.tsx,
// and run the drop statements at the top of supabase/page-feedback.sql.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { formatUKDate } from '../lib/dates'
import '../styles/page-feedback.css'

interface FeedbackItem {
  id: string
  page: string
  message: string
  created_by: string
  created_at: string
}

const UUID_SEGMENT = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi

/** One key per screen, so every student's progress page shares the same feedback. */
function pageKey(pathname: string) {
  return pathname.replace(UUID_SEGMENT, '/:id').replace(/\/$/, '') || '/'
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export default function PageFeedback() {
  const { session, isAdmin } = useAuth()
  const { pathname } = useLocation()
  const page = pageKey(pathname)

  const [items, setItems] = useState<FeedbackItem[]>([])
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [sent, setSent] = useState(false)

  const token = session?.token

  const load = useCallback(async () => {
    if (!token) return
    try {
      setItems((await rpc<FeedbackItem[] | null>('list_page_feedback', { p_token: token, p_page: page })) ?? [])
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [token, page])

  useEffect(() => {
    setItems([])
    setDraft('')
    setSent(false)
    void load()
  }, [load])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    setSaving(true)
    setError(null)
    try {
      await rpc('add_page_feedback', { p_token: token ?? null, p_page: page, p_message: draft, p_name: token ? null : name })
      setDraft('')
      setSent(true)
      await load()
    } catch (err) {
      const msg = (err as Error).message
      setError(
        /could not find the function|schema cache/i.test(msg)
          ? 'Feedback needs supabase/page-feedback-open.sql to be run in Supabase first.'
          : msg,
      )
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string) {
    if (!token) return
    try {
      await rpc('admin_delete_page_feedback', { p_token: token, p_id: id })
      await load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <aside className="pf" aria-label="Page feedback">
      {open ? (
        <div className="pf__box">
          <div className="pf__head">
            <strong>Feedback</strong>
            <code className="pf__page">{page}</code>
            <button type="button" className="pf__close" onClick={() => setOpen(false)} aria-label="Close feedback">
              ×
            </button>
          </div>

          {!session ? (
            <p className="pf__empty">Tell us what works, what doesn't, or what you'd like on this page.</p>
          ) : items.length === 0 ? (
            <p className="pf__empty">No feedback on this page yet.</p>
          ) : (
            <ul className="pf__list">
              {items.map((f) => (
                <li key={f.id} className="pf__item">
                  <p className="pf__msg">{f.message}</p>
                  <div className="pf__meta">
                    <span>
                      {f.created_by} · {formatUKDate(f.created_at.slice(0, 10))}
                    </span>
                    {isAdmin && (
                      <button type="button" className="pf__delete" onClick={() => void remove(f.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={add} className="pf__form">
            {!session && (
              <input
                className="pf__name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name (optional)"
                maxLength={80}
                aria-label="Your name (optional)"
              />
            )}
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value)
                setSent(false)
              }}
              placeholder="Add feedback about this page…"
              aria-label="Your feedback"
              maxLength={2000}
              rows={3}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !draft.trim()}>
              {saving ? 'Sending…' : 'Send feedback'}
            </button>
            {sent && <p className="pf__sent">Thank you, your feedback has been sent.</p>}
          </form>

          {error && <p className="field-error">{error}</p>}
        </div>
      ) : (
        <button type="button" className="pf__toggle" onClick={() => setOpen(true)}>
          Feedback{items.length > 0 && <span className="pf__count">{items.length}</span>}
        </button>
      )}
    </aside>
  )
}
