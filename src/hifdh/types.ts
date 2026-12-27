import type { Line, LineType, Result, Week } from './rules'

export interface Group {
  id: number
  name: string
  /** Set when the admin has ended the class (point 47); it is then on the Archive page. */
  ended_on?: string | null
}

export interface Term {
  id: number
  group_id: number
  name: string
  start_date: string
  archived: boolean
}

export interface Teacher {
  id: string
  group_id: number
  name: string
  initials: string
  colour: string | null
  student_id: string | null
  active: boolean
  /** The classes this teacher teaches (point 45). */
  group_ids?: number[]
  /** Only the admin gives admin access, as a separate setting (point 46). */
  is_admin?: boolean
}

/** A past student who can be brought into a term (point 48). */
export interface ReturningCandidate {
  id: string
  code: string
  display_name: string
  status: 'active' | 'left' | 'archived'
  group_id: number
  group_name: string
  group_ended: boolean
  last_term: string | null
}

export interface TermStudent {
  id: string
  code: string
  display_name: string
  status: 'active' | 'left' | 'archived'
  notes: string | null
  /** The student's overall target for the course, e.g. "Juz 6+7" (point 38). */
  overall_target?: string | null
  is_teacher: boolean
  pages_before: number
  projected_override: number | null
  paid: boolean
  exception_from: string | null
  exception_until: string | null
}

export interface TargetRow {
  line_id: string
  week: number
  plan: string | null
  override: string | null
}

export interface AttendanceRow {
  student_id: string
  week: number
  absent: boolean
  initials: string | null
}

export interface PairMember {
  student_id: string | null
  is_me?: boolean
  display_name: string
  revising: string | null
}

export interface Pair {
  id: number
  pair_number: number
  members: PairMember[]
}

export interface Note {
  id: string
  student_id: string
  author: string
  text: string
  visible_to_student: boolean
  created_at: string
  /** Set for a teacher's note on one week of the Weekly Record (point 36). */
  term_id?: number | null
  week?: number | null
}

export interface SelfCheck {
  line_id: string
  week: number
  checked_at: string
  /** What the student wrote about their revision (S7). */
  text?: string | null
}

export interface TermPayload {
  term: Term
  weeks: Week[]
  students: TermStudent[]
  lines: Line[]
  targets: TargetRow[]
  results: Result[]
  attendance: AttendanceRow[]
  pairs: Pair[]
  notes: Note[]
  selfchecks: SelfCheck[]
  /** Point 55: "I listened to my partner" and "My partner listened to me", by week. */
  partner_checks?: PartnerCheck[]
  /** Point 57: the student's own revision focus (sent only to that student). */
  focus?: FocusItem[]
  /** Who a teacher or the admin has marked done, by week (hifdh-week-done.sql; staff only). */
  done?: WeekDone[]
}

export interface PartnerCheck {
  student_id: string
  week: number
  i_listened: boolean
  partner_listened: boolean
}

export interface FocusItem {
  id: string
  week: number
  text: string
  /** How many times the student has revisited it that week. */
  times: number
}

/** Point 58: the written part of a term report, by section. */
export type ReportBody = Record<string, string>

/** Point 61. */
export interface Break {
  id: number
  name: string
  start_date: string
  end_date: string
}

export interface PublicCalendar {
  terms: { id: number; name: string; group_name: string; start_date: string; end_date: string }[]
  breaks: Break[]
}

/** Point 62: another course shown on the home page. */
export interface Course {
  id: number
  name: string
  summary: string | null
  schedule: string | null
  status: 'running' | 'soon' | 'finished'
  shown: boolean
}

export interface WeekDone {
  student_id: string
  week: number
  done_by: string | null
}

export interface Bootstrap {
  groups: Group[]
  terms: Term[]
  teachers: Teacher[]
}

export interface AdminStudent {
  id: string
  group_id: number
  code: string
  display_name: string
  status: 'active' | 'left' | 'archived'
  notes: string | null
  overall_target?: string | null
  link_token: string
  pin: string
  term_ids: number[]
}

export interface LineTemplate {
  label: string
  type: LineType
  has_done: boolean
  done_label: string | null
}

/** The lines a new student usually gets, matching the Overview sheet. */
export const LINE_TEMPLATES: LineTemplate[] = [
  { label: 'New Hifdh', type: 'new_hifdh', has_done: true, done_label: 'New Hifdh done' },
  { label: 'Planned pages', type: 'planned_pages', has_done: false, done_label: null },
  { label: 'Juz', type: 'juz', has_done: false, done_label: null },
  { label: '5 previous pages', type: 'prev5', has_done: true, done_label: '5 previous pages done' },
  { label: 'Revision', type: 'revision', has_done: true, done_label: 'Revision done' },
  { label: 'Previous Half', type: 'half_revision', has_done: true, done_label: 'Revision done' },
  { label: 'Old Half', type: 'half_revision', has_done: true, done_label: 'Revision done' },
  { label: 'Juz tests', type: 'juz_tests', has_done: true, done_label: 'Test result' },
  { label: 'Tajweed', type: 'tajweed', has_done: true, done_label: 'Tajweed done' },
]

/** 9.8: a student has one previous pages line, either 5 previous pages or their whole Hifdh. */
export const PREV_PAGES_OPTIONS = {
  five: { label: '5 previous pages', type: 'prev5', has_done: true, done_label: '5 previous pages done' },
  whole: { label: 'Previous pages - whole Hifdh', type: 'prev5', has_done: true, done_label: 'Previous pages done' },
} satisfies Record<string, LineTemplate>

export const DEFAULT_TEMPLATE_LABELS = ['New Hifdh', 'Planned pages', 'Juz', '5 previous pages', 'Revision', 'Juz tests']

export interface AuditEntry {
  id: number
  at: string
  actor: string
  action: string
  entity: string
  entity_key: Record<string, unknown>
  student_id: string | null
  student_name: string | null
  line_label: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

export interface StudentOpenPayload {
  student: { id: string; code: string; display_name: string; group: string }
  /** Mushaf pages (1-604) on the student's Quran map. Missing until hifdh-student-view.sql is run. */
  memorised?: number[]
  terms: TermPayload[]
}
