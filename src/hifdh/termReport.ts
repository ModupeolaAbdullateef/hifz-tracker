/**
 * Point 58 (23/12/2026): the figures in a term report, worked out from the
 * term's records. Only pages memorised during the term count (pagesDone),
 * never the pages memorised before it.
 */
import type { StudentView, TermView } from './model'
import type { ReportBody } from './types'

/** As in the course lead's own report: 15 pages is three quarters of a juz. */
export const PAGES_PER_JUZ = 20

export interface ReportFigures {
  start: string | null
  end: string | null
  weeks: number
  students: number
  paid: number
  attendancePct: number | null
  averagePages: number
  totalPages: number
  onTrack: number
  behind: number
  /** Students whose New Hifdh is set in juz, not pages, so there is no status (7.5). */
  noStatus: number
  testsPassed: number
}

const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp
export const inJuz = (pages: number) => round(pages / PAGES_PER_JUZ, 2)

const testsPassedBy = (sv: StudentView) => [...sv.cells.values()].flat().filter((c) => c.isTest && c.kind === 'pass').length

export function reportFigures(view: TermView, includeLeft: boolean): ReportFigures {
  const held = view.payload.weeks.filter((w) => !w.cancelled).map((w) => w.class_date).sort()
  const students = view.students.filter((s) => includeLeft || s.student.status !== 'left')
  const pcts = students.map((s) => s.totals.attendancePct).filter((p): p is number => p !== null)
  const total = students.reduce((n, s) => n + s.totals.pagesDone, 0)
  return {
    start: held[0] ?? null,
    end: held[held.length - 1] ?? null,
    weeks: held.length,
    students: students.length,
    paid: students.filter((s) => s.student.paid).length,
    attendancePct: pcts.length ? round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
    averagePages: students.length ? round(total / students.length) : 0,
    totalPages: round(total),
    onTrack: students.filter((s) => s.totals.status === 'On track').length,
    behind: students.filter((s) => s.totals.status === 'Behind').length,
    noStatus: students.filter((s) => s.totals.status === null).length,
    testsPassed: students.reduce((n, s) => n + testsPassedBy(s), 0),
  }
}

/** The boxes the admin fills in. They start from the last report's wording. */
export const REPORT_FIELDS: { key: string; label: string; short?: boolean }[] = [
  { key: 'overview', label: 'Course overview' },
  { key: 'schedule', label: 'Schedule', short: true },
  { key: 'group', label: 'Target group', short: true },
  { key: 'format', label: 'Format', short: true },
  { key: 'attendance_note', label: 'About attendance' },
  { key: 'structure', label: 'Course structure' },
  { key: 'outcomes_note', label: 'About the memorisation outcomes' },
  { key: 'feedback', label: 'Feedback and observations' },
  { key: 'challenges', label: 'Challenges' },
  { key: 'recommendations', label: 'Recommendations' },
  { key: 'conclusion', label: 'Conclusion' },
]

export type ReportBlock = { kind: 'heading' | 'text' | 'bullet'; text: string } | { kind: 'fact'; label: string; text: string }

/** Lines starting with "-" or "•" become bullets; other lines are paragraphs. */
function prose(text: string | undefined): ReportBlock[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/^[-•]\s*/.test(l) ? { kind: 'bullet', text: l.replace(/^[-•]\s*/, '') } : { kind: 'text', text: l }))
}

/** The whole report as simple blocks, used for the page, the PDF and Word alike. Empty parts are left out. */
export function reportBlocks(f: ReportFigures, body: ReportBody, staff: number, longDate: (iso: string) => string): ReportBlock[] {
  const fact = (label: string, text: string | undefined): ReportBlock[] => (text?.trim() ? [{ kind: 'fact', label, text: text.trim() }] : [])
  const section = (heading: string, blocks: ReportBlock[]): ReportBlock[] => (blocks.length ? [{ kind: 'heading', text: heading }, ...blocks] : [])
  return [
    ...section('Course overview', [
      ...prose(body.overview),
      ...fact('Course dates', f.start && f.end ? `${longDate(f.start)} to ${longDate(f.end)} (${f.weeks} weekly classes)` : ''),
      ...fact('Schedule', body.schedule),
      ...fact('Target group', body.group),
      ...fact('Format', body.format),
    ]),
    ...section('Participation and attendance', [
      ...fact('Students', `${f.students} (${f.paid} paid)`),
      ...fact('Teachers and assistants', String(staff)),
      ...fact('Average attendance', f.attendancePct === null ? 'No classes held yet' : `${f.attendancePct}%`),
      ...prose(body.attendance_note),
    ]),
    ...section('Course structure', prose(body.structure)),
    ...section('Memorisation outcomes', [
      ...fact('Average memorised per student', `${f.averagePages} pages (${inJuz(f.averagePages)} juz)`),
      ...fact('Memorised by the whole class', `${f.totalPages} pages (${inJuz(f.totalPages)} juz)`),
      ...fact('On track', `${f.onTrack} on track, ${f.behind} behind${f.noStatus ? `, ${f.noStatus} not measured in pages` : ''}`),
      ...fact('Juz tests passed', String(f.testsPassed)),
      ...prose(body.outcomes_note),
    ]),
    ...section('Feedback and observations', prose(body.feedback)),
    ...section('Challenges', prose(body.challenges)),
    ...section('Recommendations', prose(body.recommendations)),
    ...section('Conclusion', prose(body.conclusion)),
  ]
}

/** Downloads the report as a Word document. The Word library loads only when it is needed. */
export async function downloadWord(title: string, sub: string, blocks: ReportBlock[], fileName: string) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx')
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 } } },
        children: [
          new Paragraph({ text: title, heading: HeadingLevel.TITLE }),
          new Paragraph({ text: sub, spacing: { after: 200 } }),
          ...blocks.map((b) => {
            if (b.kind === 'heading') return new Paragraph({ text: b.text, heading: HeadingLevel.HEADING_1, spacing: { before: 280, after: 100 } })
            if (b.kind === 'fact')
              return new Paragraph({
                children: [new TextRun({ text: `${b.label}: `, bold: true }), new TextRun(b.text)],
                spacing: { after: 60 },
              })
            return new Paragraph({ text: b.text, bullet: b.kind === 'bullet' ? { level: 0 } : undefined, spacing: { after: 100 } })
          }),
        ],
      },
    ],
  })
  const url = URL.createObjectURL(await Packer.toBlob(doc))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
