/**
 * Small helpers for the Weekly Record (27/11/2026 review): the real target
 * for each line (never "no target"), the overall target and term progress.
 */
import type { StudentView } from './model'
import { isRevisionLine, isTestText, parsePages, type Line, type WeekCell } from './rules'

const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** "2-3 pages a week" from the New Hifdh label, else from the Planned pages line. */
export function weeklyPagesText(sv: StudentView): string | null {
  const nh = sv.lines.find((l) => l.type === 'new_hifdh')
  const m = nh && /(\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*pages?\s*(?:a|per)\s*week/i.exec(nh.label)
  if (m) {
    const amount = m[1].replace(/\s*[-–]\s*/, '-')
    return `${amount} page${amount === '1' ? '' : 's'} a week`
  }
  const planned = sv.lines.find((l) => l.type === 'planned_pages')
  const amounts = (planned ? sv.cells.get(planned.id) ?? [] : [])
    .map((c) => parsePages(c.plan))
    .filter((n): n is number => n !== null && n > 0)
  if (amounts.length === 0) return null
  const lo = Math.min(...amounts)
  const hi = Math.max(...amounts)
  return lo === hi ? `${fmt(lo)} page${lo === 1 ? '' : 's'} a week` : `${fmt(lo)}-${fmt(hi)} pages a week`
}

/** The overall target for the course, e.g. "Juz 6+7" (point 38): set by the admin, else read from the New Hifdh label. */
export function overallTarget(sv: StudentView): string | null {
  const set = sv.student.overall_target?.trim()
  if (set) return set.replace(/^target\s*/i, '')
  const nh = sv.lines.find((l) => l.type === 'new_hifdh')
  const m = nh && /\bjuz\s*(\d{1,2}(?:\s*(?:[-–+,&]|and)\s*\d{1,2})*)/i.exec(nh.label)
  return m ? `Juz ${m[1].replace(/\s+/g, '')}` : null
}

/**
 * Pages planned for one week, as the colour rule (9.2) sees it: a number on
 * the New Hifdh line itself, else the Planned pages line.
 */
export function plannedPages(sv: StudentView, week: number): number | null {
  const nh = sv.lines.find((l) => l.type === 'new_hifdh')
  const nc = nh ? sv.cells.get(nh.id)?.find((c) => c.week === week) : undefined
  const own = parsePages(nc?.target)
  if (own !== null) return own
  const planned = sv.lines.find((l) => l.type === 'planned_pages')
  const pc = planned ? sv.cells.get(planned.id)?.find((c) => c.week === week) : undefined
  return parsePages(pc?.target ?? pc?.plan)
}

/** The target text shown under a line on the Weekly Record. Never "no target". */
export function targetText(sv: StudentView, line: Line, cell: WeekCell | undefined): string | null {
  if (line.type === 'new_hifdh') {
    const pages = plannedPages(sv, cell?.week ?? 0)
    if (pages !== null) return `Target ${fmt(pages)} page${pages === 1 ? '' : 's'}`
    if (cell?.target && !isTestText(cell.target)) return `Target ${cell.target}`
    const weekly = weeklyPagesText(sv)
    return weekly ? `Target ${weekly}` : null
  }
  if (line.type === 'prev5') {
    if (cell?.target && !isTestText(cell.target) && parsePages(cell.target) === null) return cell.target
    return /whole/i.test(line.label) ? 'Whole Hifdh' : '5 pages'
  }
  if (isRevisionLine(line)) return cell?.target ? `This week: ${cell.target}` : null
  if (cell?.target) return cell.target
  return null
}

/** Pages memorised this term against the term's target (point 37). */
export function termProgress(sv: StudentView): { done: number; target: number; pct: number } {
  const done = sv.totals.pagesDone
  const target = Math.max(0, Math.round((sv.totals.totalProjected - Number(sv.student.pages_before ?? 0)) * 100) / 100)
  return { done, target, pct: target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0 }
}

/** The juz test due in a week, if any: there is only ever one, on the Juz tests line (T4). */
export function testThisWeek(sv: StudentView, week: number): { line: Line; cell: WeekCell } | null {
  for (const line of sv.lines) {
    const cell = sv.cells.get(line.id)?.find((c) => c.week === week)
    if (cell && cell.isTest && !cell.cancelled) return { line, cell }
  }
  return null
}

/** The previous pages line (5 previous pages or whole Hifdh). */
export const prevLine = (sv: StudentView) => sv.lines.find((l) => l.type === 'prev5') ?? null
export const tajweedLine = (sv: StudentView) =>
  sv.lines.find((l) => l.type === 'tajweed' || (l.type === 'custom' && /tajweed/i.test(l.label))) ?? null
export const revisionLines = (sv: StudentView) => sv.lines.filter((l) => isRevisionLine(l) && l.has_done)
export const newHifdhLine = (sv: StudentView) => sv.lines.find((l) => l.type === 'new_hifdh') ?? null
