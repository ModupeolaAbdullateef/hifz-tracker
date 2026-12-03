import type { ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { BrandTile } from '../ui'

/** Brand bar used by every public page and the student's own record. */
export function PublicTop({ right }: { right?: ReactNode }) {
  const { session } = useAuth()
  return (
    <header className="pub-top no-print">
      <div className="pub-top__inner">
        <Link to="/" className="brand">
          <BrandTile size={40} />
          <div>
            <b>Hifdh Portal</b>
          </div>
        </Link>
        {right ?? (
          <nav className="pub-nav" aria-label="Site">
            <NavLink to="/" end>
              Home
            </NavLink>
            <NavLink to="/record" className="pub-nav__login">
              Student login
            </NavLink>
            <NavLink to="/resources">Resources</NavLink>
            <NavLink to={session ? '/staff' : '/staff/login'}>{session ? 'Staff area' : 'Staff login'}</NavLink>
          </nav>
        )}
      </div>
      <div className="hlline" />
    </header>
  )
}

export function PublicFoot() {
  const { session } = useAuth()
  return (
    <footer className="pub-foot no-print">
      <div className="pub-foot__inner">
        <span>
          <b>Hifdh Portal</b> · Online Hifdh classes
        </span>
        <Link to="/resources">Resources</Link>
        <Link to="/record">Student login</Link>
        <Link to={session ? '/staff' : '/staff/login'}>{session ? 'Staff area' : 'Staff login'}</Link>
      </div>
    </footer>
  )
}

export default function PublicLayout({
  children,
  narrow,
  strip,
}: {
  children: ReactNode
  narrow?: boolean
  /** Shown straight under the brand bar (the tips strip). */
  strip?: ReactNode
}) {
  return (
    <div className="pub">
      <PublicTop />
      {strip}
      <main className={`pub-main ${narrow ? 'pub-main--narrow' : ''}`}>{children}</main>
      <PublicFoot />
    </div>
  )
}
