/**
 * Portal building blocks: icons, page heads, panels, stat tiles, pills and
 * the dialog. Layout and look follow the portal design system in
 * src/styles/global.css (side menu, panels, gold-free own colour theme).
 */
import { useEffect, useRef, type ReactNode } from 'react'

// ---------------------------------------------------------------------------
// Icons (24x24 line icons, drawn with currentColor)
// ---------------------------------------------------------------------------

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  grad: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M17 6l3 3M14 9l2 2"/>',
  star: '<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  layers: '<path d="M12 2l10 6-10 6L2 8z"/><path d="M2 16l10 6 10-6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  print: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  chevron: '<path d="M9 18l6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  wifi: '<path d="M5 12.6a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><path d="M12 20h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
} as const

export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'ico' }: { name: IconName; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
}

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

/** The portal mark: an open book on a rounded tile. */
export function BrandTile({ size = 44 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size * 0.8} height={size * 0.8}>
        <path
          d="M32 21.9C28.6 19 21.9 18.1 15.5 19.7V46c6.4-1.6 13.1-.7 16.5 2 3.4-2.7 10.1-3.6 16.5-2V19.7C41.9 18.1 35.2 19 32 21.9Z"
          fill="var(--brand)"
        />
        <path d="M32 22v24.6" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" />
      </svg>
    </span>
  )
}

// ---------------------------------------------------------------------------
// Page structure
// ---------------------------------------------------------------------------

export function PageHead({
  eyebrow,
  title,
  sub,
  actions,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions && <div className="actions no-print">{actions}</div>}
    </div>
  )
}

export function Panel({
  title,
  count,
  extra,
  children,
  flush,
  className = '',
  accent,
}: {
  title?: ReactNode
  count?: number | string
  extra?: ReactNode
  children?: ReactNode
  /** No padding round the body (for lists and tables that run edge to edge). */
  flush?: boolean
  className?: string
  /** A coloured top border, e.g. 'crit', 'warn', 'good', 'info', 'test'. */
  accent?: string
}) {
  return (
    <section className={`panel ${accent ? `panel--${accent}` : ''} ${className}`}>
      {title !== undefined && (
        <div className="panel-h">
          <h2>{title}</h2>
          {count !== undefined && <span className="count num">{count}</span>}
          {extra && <div className="panel-x">{extra}</div>}
        </div>
      )}
      <div className={flush ? '' : 'panel-b'}>{children}</div>
    </section>
  )
}

export function Stat({
  value,
  label,
  tone,
  note,
  onClick,
}: {
  value: ReactNode
  label: ReactNode
  tone?: 'crit' | 'good' | 'warn' | 'info'
  note?: ReactNode
  onClick?: () => void
}) {
  const inner = (
    <>
      <span className={`v num ${tone ? `t-${tone}` : ''}`}>{value}</span>
      <span className="l">{label}</span>
      {note && <span className="w">{note}</span>}
    </>
  )
  return onClick ? (
    <button type="button" className="stat" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="stat">{inner}</div>
  )
}

export function Pill({ tone = 'muted', children }: { tone?: 'muted' | 'good' | 'crit' | 'warn' | 'info' | 'accent'; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

export function Dialog({
  title,
  onClose,
  children,
  wide,
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.dialog-x)')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [onClose])
  return (
    <div className="scrim" onClick={onClose}>
      <div
        ref={ref}
        className={`dialog ${wide ? 'dialog--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog-h">
          <h2>{title}</h2>
          <button type="button" className="dialog-x" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** Initials from a display name, for the round avatar. */
export function initialsOf(name: string): string {
  const parts = name
    .replace(/^(dr|md|hafidh|hafiz|sh|shaykh|ustadh|ustadha)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}
