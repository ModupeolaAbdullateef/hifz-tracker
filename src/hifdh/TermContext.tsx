import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../context/AuthContext'
import { todayLondonISO } from '../lib/dates'
import {
  absentRpcArgs,
  weekDoneRpcArgs,
  friendlySqlError,
  getBootstrap,
  getTermData,
  resultRpcArgs,
  setTargets as apiSetTargets,
  setWeekNote,
} from './api'
import { buildTermView, patchAbsent, patchResult, patchTargets, patchWeekDone, patchWeekNote, type TermView } from './model'
import { pendingCount, queueWrite, REJECTED_EVENT } from './sync'
import type { Bootstrap, Group, Term, TermPayload } from './types'

interface TermContextValue {
  boot: Bootstrap | null
  groups: Group[]
  group: Group | null
  terms: Term[]
  term: Term | null
  view: TermView | null
  /** The selected class has ended (point 47): its records are read-only. */
  readOnly: boolean
  today: string
  loading: boolean
  error: string | null
  /** The initials stamped on results; defaults to the logged-in teacher's. */
  initials: string
  setInitials: (i: string) => void
  selectGroup: (id: number) => void
  selectTerm: (id: number) => void
  reloadBoot: () => Promise<void>
  reloadTerm: () => Promise<void>
  /** Fetches the latest entries without a spinner (opening a student, the Overview). */
  refresh: () => void
  saveResult: (lineId: string, week: number, value: string, note?: string | null, initials?: string | null) => Promise<void>
  setAbsent: (studentId: string, week: number, absent: boolean) => Promise<void>
  /** Feedback 10/12/2026: "Mark as done" (or undo) for a student and week. */
  setWeekDone: (studentId: string, week: number, done: boolean) => Promise<void>
  saveTargets: (lineId: string, field: 'plan' | 'override', items: { week: number; text: string | null }[]) => Promise<void>
  /** The teacher's note for a student and week (point 36). */
  saveWeekNote: (studentId: string, week: number, text: string) => Promise<void>
}

const TermContext = createContext<TermContextValue | undefined>(undefined)

const GROUP_KEY = 'hifdh_group'
const TERM_KEY = 'hifdh_term'
const TERM_LOGIN_KEY = 'hifdh_term_login'

/**
 * Feedback 09/12/2026: the chosen term used to be remembered on the device
 * for good, so a phone could stay on an older term than everyone else's,
 * even after logging out and in. It now lasts for one login only; a new
 * login opens the current term.
 */
function readTerm(token: string | undefined): number | null {
  try {
    return token && localStorage.getItem(TERM_LOGIN_KEY) === token ? readNumber(TERM_KEY) : null
  } catch {
    return null
  }
}

function readNumber(key: string): number | null {
  try {
    const v = localStorage.getItem(key)
    return v ? Number(v) : null
  } catch {
    return null
  }
}

function writeNumber(key: string, v: number) {
  try {
    localStorage.setItem(key, String(v))
  } catch {
    // ignore
  }
}

export function TermProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [groupId, setGroupId] = useState<number | null>(() => session?.group_id ?? readNumber(GROUP_KEY))
  const [termId, setTermId] = useState<number | null>(() => readTerm(session?.token))
  const [payload, setPayload] = useState<TermPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [initials, setInitials] = useState(session?.initials ?? '')
  const today = todayLondonISO()

  const reloadBoot = useCallback(async () => {
    if (!session) return
    try {
      setBoot(await getBootstrap(session.token))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the portal.')
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    void reloadBoot()
  }, [reloadBoot])

  const groups = boot?.groups ?? []
  const group = groups.find((g) => g.id === groupId) ?? groups[0] ?? null
  const terms = useMemo(() => (boot?.terms ?? []).filter((t) => t.group_id === group?.id), [boot, group?.id])
  const term = terms.find((t) => t.id === termId) ?? terms.find((t) => !t.archived) ?? terms[0] ?? null

  const reloadTerm = useCallback(async () => {
    if (!session || !term) {
      setPayload(null)
      if (boot) setLoading(false)
      return
    }
    setLoading(true)
    try {
      setPayload(await getTermData(session.token, term.id))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load this term.')
    } finally {
      setLoading(false)
    }
  }, [session, term, boot])

  useEffect(() => {
    void reloadTerm()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token, term?.id, boot])

  // Post-live feedback 4: another teacher's entries used to appear only after
  // logging in again. Fetch the term quietly (no spinner) every minute while
  // the page is open, and as soon as the phone or tab comes back into view.
  // A fetch is thrown away if this device saved something while it was
  // running, or still has entries waiting to sync, so nothing typed here is
  // ever shown as undone.
  const writeSeq = useRef(0)
  const lastQuiet = useRef(0)
  const quietRefresh = useCallback(
    async (minGap = 10000) => {
      if (!session || !term || document.visibilityState !== 'visible' || pendingCount() > 0) return
      if (Date.now() - lastQuiet.current < minGap) return
      lastQuiet.current = Date.now()
      const seq = writeSeq.current
      const termId = term.id
      try {
        const fresh = await getTermData(session.token, termId)
        if (seq === writeSeq.current && pendingCount() === 0) {
          setPayload((p) => (p && p.term.id === termId ? fresh : p))
        }
      } catch {
        // No signal or a passing error: try again next time.
      }
    },
    [session, term],
  )

  useEffect(() => {
    const onShow = () => void quietRefresh()
    // Feedback 09/12/2026: every 30 seconds rather than every minute.
    const timer = window.setInterval(onShow, 30000)
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    window.addEventListener('online', onShow)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
      window.removeEventListener('online', onShow)
    }
  }, [quietRefresh])

  // A change the server refused (or that failed outright) must not stay on
  // screen as if it were saved: reload what is really saved.
  const showSaved = useCallback(() => {
    lastQuiet.current = 0
    void quietRefresh(0)
  }, [quietRefresh])

  useEffect(() => {
    window.addEventListener(REJECTED_EVENT, showSaved)
    return () => window.removeEventListener(REJECTED_EVENT, showSaved)
  }, [showSaved])

  const refresh = useCallback(() => void quietRefresh(3000), [quietRefresh])

  const view = useMemo(() => (payload ? buildTermView(payload, today) : null), [payload, today])

  const selectGroup = useCallback((id: number) => {
    writeNumber(GROUP_KEY, id)
    setGroupId(id)
    setTermId(null)
  }, [])

  const selectTerm = useCallback(
    (id: number) => {
      writeNumber(TERM_KEY, id)
      try {
        if (session) localStorage.setItem(TERM_LOGIN_KEY, session.token)
      } catch {
        // ignore
      }
      setTermId(id)
    },
    [session],
  )

  // A new login in the same open tab starts from the current term too.
  const lastToken = useRef(session?.token)
  useEffect(() => {
    if (session?.token !== lastToken.current) {
      lastToken.current = session?.token
      setTermId(readTerm(session?.token))
    }
  }, [session?.token])

  const by = session ? `${session.display_name}${session.initials ? ` (${session.initials})` : ''}` : ''

  const saveResult = useCallback(
    async (lineId: string, week: number, value: string, note: string | null = null, who: string | null = null) => {
      if (!session) return
      writeSeq.current++
      const stamp = (who ?? initials).trim().toUpperCase() || null
      setPayload((p) => (p ? patchResult(p, lineId, week, value, value ? stamp : null, note, by) : p))
      try {
        await queueWrite(
          `result:${lineId}:${week}`,
          'hf_set_result',
          resultRpcArgs(session.token, {
            lineId,
            week,
            value,
            initials: stamp,
            note,
          }),
        )
      } catch (e) {
        showSaved()
        throw new Error(`Not saved: ${e instanceof Error ? e.message : 'please try again.'}`)
      }
    },
    [session, initials, by, showSaved],
  )

  const setAbsent = useCallback(
    async (studentId: string, week: number, absent: boolean) => {
      if (!session || !term) return
      writeSeq.current++
      const stamp = initials.trim().toUpperCase() || null
      setPayload((p) => (p ? patchAbsent(p, studentId, week, absent, stamp, by) : p))
      try {
        await queueWrite(
          `absent:${studentId}:${week}`,
          'hf_set_absent',
          absentRpcArgs(session.token, {
            termId: term.id,
            studentId,
            week,
            absent,
            initials: stamp,
          }),
        )
      } catch (e) {
        showSaved()
        throw new Error(`Not saved: ${e instanceof Error ? e.message : 'please try again.'}`)
      }
    },
    [session, term, initials, by, showSaved],
  )

  const setWeekDone = useCallback(
    async (studentId: string, week: number, done: boolean) => {
      if (!session || !term) return
      writeSeq.current++
      setPayload((p) => (p ? patchWeekDone(p, studentId, week, done, by) : p))
      try {
        await queueWrite(`done:${studentId}:${week}`, 'hf_set_week_done', weekDoneRpcArgs(session.token, term.id, studentId, week, done))
      } catch (e) {
        showSaved()
        throw new Error(friendlySqlError(e, 'hifdh-week-done.sql'))
      }
    },
    [session, term, by, showSaved],
  )

  const saveTargets = useCallback(
    async (lineId: string, field: 'plan' | 'override', items: { week: number; text: string | null }[]) => {
      if (!session) return
      writeSeq.current++
      setPayload((p) => (p ? patchTargets(p, lineId, field, items) : p))
      try {
        await apiSetTargets(session.token, lineId, field, items)
      } catch (e) {
        // Feedback 09/12/2026: a failed Current juz change used to stay on this phone only.
        showSaved()
        throw e
      }
    },
    [session, showSaved],
  )

  const saveWeekNote = useCallback(
    async (studentId: string, week: number, text: string) => {
      if (!session || !term) return
      const author = session.initials || session.display_name
      writeSeq.current++
      try {
        await setWeekNote(session.token, term.id, studentId, week, text)
      } catch (e) {
        throw new Error(friendlySqlError(e))
      }
      setPayload((p) => (p ? patchWeekNote(p, studentId, week, text, author) : p))
    },
    [session, term],
  )

  const value: TermContextValue = {
    boot,
    groups,
    group,
    terms,
    term,
    view,
    readOnly: !!group?.ended_on,
    today,
    loading: loading && !payload,
    error,
    initials,
    setInitials,
    selectGroup,
    selectTerm,
    reloadBoot,
    reloadTerm,
    refresh,
    saveResult,
    setAbsent,
    setWeekDone,
    saveTargets,
    saveWeekNote,
  }

  return <TermContext.Provider value={value}>{children}</TermContext.Provider>
}

export function useTerm() {
  const ctx = useContext(TermContext)
  if (!ctx) throw new Error('useTerm must be used within TermProvider')
  return ctx
}
