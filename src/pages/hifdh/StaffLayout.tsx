import { useCallback, useEffect, useState } from 'react'
import { Link, matchPath, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBanner, LoadingState } from '../../components/LoadingAndEmpty'
import { useAuth } from '../../context/AuthContext'
import { formatUKDate } from '../../lib/dates'
import { RevisionPortionList, SyncBadge } from '../../hifdh/components'
import { TermProvider, useTerm } from '../../hifdh/TermContext'
import { BrandTile, Dialog, Icon, initialsOf, PageHead, type IconName } from '../../ui'

export default function StaffLayout() {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) return <Navigate to="/staff/login" replace state={{ from: location.pathname }} />
  return (
    <TermProvider>
      <Shell />
    </TermProvider>
  )
}

interface NavItem {
  to: string
  /** Shown to the admin only, inside a section teachers can see. */
  adminOnly?: boolean
  label: string
  icon: IconName
  /** Short label for the phone bottom bar. */
  short?: string
  end?: boolean
  /** One line under the page title. */
  sub?: string
  /** The page draws its own head (it needs a week picker or similar). */
  ownHead?: boolean
}

interface NavSection {
  title: string
  adminOnly: boolean
  items: NavItem[]
}

/** T9: tabs grouped Teaching, Students, Set-up, Data. Teachers see Teaching only. */
const NAV: NavSection[] = [
  {
    title: 'Teaching',
    adminOnly: false,
    items: [
      { to: '/staff', label: 'Weekly Record', short: 'Weekly Record', icon: 'pen', end: true, ownHead: true },
      { to: '/staff/week', label: 'This week issues', short: 'This week issues', icon: 'flag', ownHead: true, adminOnly: true },
      { to: '/staff/overview', label: 'Overview', icon: 'grid', ownHead: true },
      { to: '/staff/reminders', label: 'Reminders', icon: 'chat', ownHead: true },
    ],
  },
  {
    title: 'Students',
    adminOnly: true,
    items: [
      { to: '/staff/admin/add-student', label: 'Add a Student', icon: 'plus', sub: 'One form: details, lines, overall target and Quran memorisation.' },
      { to: '/staff/admin/students', label: 'Students', icon: 'users', sub: 'Edit or rename, mark leavers and send personal links.' },
      { to: '/staff/admin/partners', label: 'Partners', icon: 'link', sub: 'Revision pairs (or a three) for this term.' },
      { to: '/staff/admin/registration', label: 'Registration', icon: 'check', sub: 'Who is registered this term and who has paid.' },
      { to: '/staff/admin/attendance', label: 'Attendance', icon: 'cal', sub: 'Weekly attendance for the students you choose, to print or save as PDF.' },
      { to: '/staff/admin/enquiries', label: 'Enquiries', icon: 'inbox', sub: 'Interest forms sent from the home page.' },
    ],
  },
  {
    title: 'Set-up',
    adminOnly: true,
    items: [
      { to: '/staff/admin/terms', label: 'Terms', icon: 'cal', sub: '10-week terms, their class dates, breaks and returning students.' },
      { to: '/staff/admin/teachers', label: 'Teachers', icon: 'grad', sub: 'Teachers, their initials and the classes they teach.' },
      {
        to: '/staff/admin/archive',
        label: 'Archive',
        icon: 'layers',
        sub: 'End a class when it finishes, view or export ended classes, reopen one, or add a new class.',
      },
      { to: '/staff/admin/codes', label: 'Codes', icon: 'key', sub: 'The login codes for each group and for admin.' },
      { to: '/staff/admin/courses', label: 'Other courses', icon: 'layers', sub: 'The other courses shown on the home page.' },
      { to: '/staff/admin/tips', label: 'Tips', icon: 'star', sub: 'Tips and announcements shown on the public pages.' },
      { to: '/staff/admin/docs', label: 'Resources', icon: 'book', sub: 'Upload documents for the public Resources page (formerly Useful docs).' },
    ],
  },
  {
    title: 'Data',
    adminOnly: true,
    items: [
      { to: '/staff/admin/import', label: 'Import', icon: 'upload', sub: 'Bring in the Brothers and Sisters record sheets.' },
      { to: '/staff/admin/report', label: 'Term report', icon: 'chart', sub: 'A report for this class and term, to PDF or Word.' },
      { to: '/staff/admin/export', label: 'Export', icon: 'download', sub: 'The Overview or any student record, to PDF or Excel.' },
      { to: '/staff/admin/audit', label: 'Audit', icon: 'history', sub: 'Who changed what, and when. Undo a change.' },
    ],
  },
]

const ALL_ITEMS = NAV.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title })))

const NAVMIN_KEY = 'hifdh_navmin'

function readNavMin(): boolean {
  try {
    return localStorage.getItem(NAVMIN_KEY) === '1'
  } catch {
    return false
  }
}

function Shell() {
  const { session, isAdmin, logout } = useAuth()
  const { groups, group, terms, term, selectGroup, selectTerm, loading, error, initials, readOnly } = useTerm()
  const navigate = useNavigate()
  const location = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const [navMin, setNavMin] = useState(readNavMin)

  useEffect(() => {
    document.body.classList.toggle('navmin', navMin)
    try {
      localStorage.setItem(NAVMIN_KEY, navMin ? '1' : '0')
    } catch {
      // ignore
    }
    return () => document.body.classList.remove('navmin')
  }, [navMin])

  const closeMore = useCallback(() => setMoreOpen(false), [])

  // A new page starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  async function handleLogout() {
    await logout()
    navigate('/staff/login')
  }

  // This week issues is for the admin only (stakeholder, 30/11/2026).
  const sections = NAV.filter((s) => isAdmin || !s.adminOnly).map((s) => ({
    ...s,
    items: s.items.filter((i) => isAdmin || !i.adminOnly),
  }))
  const current = ALL_ITEMS.find((i) => matchPath({ path: i.to, end: true }, location.pathname))
  const wide = location.pathname === '/staff/overview' || location.pathname.startsWith('/staff/student/')

  // Phone bottom bar by role: Weekly Record, This week issues and Menu for the admin.
  // Post-live feedback 10: teachers now get Weekly Record, Overview and Menu
  // (Reminders), so they can reach the Overview on a phone too.
  const teaching = sections[0].items
  const bottom: NavItem[] = isAdmin
    ? [teaching[0], teaching[1]]
    : teaching.filter((i) => i.to === '/staff' || i.to === '/staff/overview')
  const inBottom = bottom.some((b) => matchPath({ path: b.to, end: true }, location.pathname))

  useEffect(() => {
    document.body.classList.toggle('role-teacher', !isAdmin)
    return () => document.body.classList.remove('role-teacher')
  }, [isAdmin])

  const roleText = isAdmin ? 'Admin' : `${group?.name ?? ''} teacher`.trim()

  return (
    <div className="shell">
      <aside className="side no-print" aria-label="Main menu">
        {/* The logo always goes to the home page; "Staff area" there comes back here. */}
        <Link to="/" className="brand" title="Home">
          <BrandTile />
          <div>
            <b>Hifdh Portal</b>
          </div>
        </Link>
        <div className="hlline" />
        <nav className="nav">
          {sections.map((s) => (
            <div key={s.title} style={{ display: 'contents' }}>
              <div className="nav-h">{s.title}</div>
              {s.items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} title={i.label}>
                  <Icon name={i.icon} />
                  <span className="nl">{i.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          On a phone, use “Add to Home Screen” in the browser menu to open the portal like an app.
        </div>
      </aside>

      <div className="main">
        <header className="topbar no-print">
          <button
            type="button"
            className="btn sm menubtn"
            onClick={() => setNavMin((v) => !v)}
            aria-pressed={navMin}
            title="Fold or open the menu"
          >
            <Icon name="menu" /> Menu
          </button>
          <Link to="/" className="mobile-brand" aria-label="Hifdh Portal home" title="Home">
            <BrandTile size={30} />
          </Link>
          {/* Point 45: a teacher with more than one class picks which one to enter; the list has only their classes. */}
          {groups.length > 1 ? (
            <select aria-label="Class" value={group?.id ?? ''} onChange={(e) => selectGroup(Number(e.target.value))}>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.ended_on ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          ) : (
            group && <span className="pill pill-accent">{group.name}</span>
          )}
          {terms.length > 0 && (
            <select aria-label="Term" value={term?.id ?? ''} onChange={(e) => selectTerm(Number(e.target.value))}>
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.archived ? ' (history)' : ''}
                </option>
              ))}
            </select>
          )}
          <SyncBadge />
          <div className="who">
            <div className="name">
              <b>{session?.display_name}</b>
              <small>
                {roleText}
                {initials ? ` · ${initials}` : ''}
              </small>
            </div>
            <span className="avatar" aria-hidden="true">
              {initials || initialsOf(session?.display_name ?? '')}
            </span>
            <button type="button" className="btn sm" onClick={handleLogout} title="Log out">
              <Icon name="out" />
              <span className="lo-text">Log out</span>
            </button>
          </div>
        </header>

        <main className={`content ${wide ? 'content--wide' : ''}`}>
          {current && !current.ownHead && (
            <PageHead
              eyebrow={[current.section, group?.name, term?.name].filter(Boolean).join(' · ')}
              title={current.label}
              sub={current.sub}
            />
          )}
          {readOnly && group?.ended_on && (
            <p className="ended-banner no-print" role="status">
              <b>{group.name}</b> ended on {formatUKDate(group.ended_on)}. Its records are read-only; you can view, print and export
              them. To make changes, reopen it on the <Link to="/staff/admin/archive">Archive</Link> page.
            </p>
          )}
          {error && <ErrorBanner text={error} />}
          {loading ? <LoadingState /> : <Outlet />}
        </main>
      </div>

      <nav className="bottombar no-print" aria-label="Main menu">
        {bottom.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end}>
            <Icon name={i.icon} />
            {i.short ?? i.label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMoreOpen(true)} aria-current={!inBottom ? 'page' : undefined}>
          <Icon name="menu" />
          Menu
        </button>
      </nav>

      {moreOpen && (
        <Dialog title="Menu" onClose={closeMore}>
          <div className="morelist">
            {sections.map((s) => (
              <div key={s.title}>
                <div className="nav-h">{s.title}</div>
                {s.items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end} onClick={closeMore}>
                    <Icon name={i.icon} />
                    <span>{i.label}</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </div>
        </Dialog>
      )}
      <RevisionPortionList />
    </div>
  )
}
