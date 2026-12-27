import { supabase } from '../lib/supabase'
import { SESSION_EXPIRED_EVENT } from '../lib/api'
import type { LineType } from './rules'
import type {
  AdminStudent,
  AuditEntry,
  Bootstrap,
  Break,
  Course,
  PublicCalendar,
  ReportBody,
  ReturningCandidate,
  StudentOpenPayload,
  TermPayload,
} from './types'

export class NetworkError extends Error {}

function isNetworkFailure(message: string): boolean {
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(message)
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('You are offline.')
  }
  let res
  try {
    res = await supabase.rpc(fn, args)
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : 'Network error')
  }
  const { data, error } = res
  if (error) {
    if (isNetworkFailure(error.message)) throw new NetworkError(error.message)
    if ('p_token' in args && /session expired|not signed in/i.test(error.message)) {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    }
    throw new Error(error.message)
  }
  if (data && typeof data === 'object' && !Array.isArray(data) && 'error' in data && typeof data.error === 'string') {
    throw new Error(data.error)
  }
  return data as T
}

// ---------- Login ----------

export interface LoginStart {
  role: 'admin' | 'teacher'
  group_id: number | null
  group_name: string | null
  teachers: { id: string; name: string; initials: string; group_id: number; group_name: string }[]
}

export const loginStart = (code: string) => rpc<LoginStart>('hf_login_start', { p_code: code })

export interface LoginResult {
  token: string
  role: 'admin' | 'teacher'
  group_id: number | null
  display_name: string
  initials: string
  teacher_id: string | null
  expires_at: string
}

export const login = (code: string, teacherId: string | null, name: string | null, initials: string | null) =>
  rpc<LoginResult>('hf_login', { p_code: code, p_teacher_id: teacherId, p_name: name, p_initials: initials })

// ---------- Reading ----------

export const getBootstrap = (token: string) => rpc<Bootstrap>('hf_bootstrap', { p_token: token })

export const getTermData = (token: string, termId: number) =>
  rpc<TermPayload>('hf_term_data', { p_token: token, p_term_id: termId })

export const getStudentHistory = (token: string, studentId: string) =>
  rpc<TermPayload[]>('hf_student_history', { p_token: token, p_student_id: studentId })

// ---------- Recording ----------

export interface ResultArgs {
  lineId: string
  week: number
  value: string
  initials: string | null
  note: string | null
}

export const resultRpcArgs = (token: string, a: ResultArgs) => ({
  p_token: token,
  p_line_id: a.lineId,
  p_week: a.week,
  p_value: a.value,
  p_initials: a.initials,
  p_note: a.note,
})

export interface AbsentArgs {
  termId: number
  studentId: string
  week: number
  absent: boolean
  initials: string | null
}

export const absentRpcArgs = (token: string, a: AbsentArgs) => ({
  p_token: token,
  p_term_id: a.termId,
  p_student_id: a.studentId,
  p_week: a.week,
  p_absent: a.absent,
  p_initials: a.initials,
})

export const setTargets = (
  token: string,
  lineId: string,
  field: 'plan' | 'override',
  targets: { week: number; text: string | null }[],
) => rpc<void>('hf_set_targets', { p_token: token, p_line_id: lineId, p_field: field, p_targets: targets })

export const addNote = (token: string, studentId: string, text: string, visible: boolean) =>
  rpc<void>('hf_add_note', { p_token: token, p_student_id: studentId, p_text: text, p_visible: visible })

export const setNoteVisibility = (token: string, noteId: string, visible: boolean) =>
  rpc<void>('hf_set_note_visibility', { p_token: token, p_note_id: noteId, p_visible: visible })

export const deleteNote = (token: string, noteId: string) =>
  rpc<void>('hf_delete_note', { p_token: token, p_note_id: noteId })

// ---------- Admin: students and lines ----------

export const getAdminStudents = (token: string, groupId: number) =>
  rpc<AdminStudent[]>('hf_admin_students', { p_token: token, p_group_id: groupId })

export interface UpsertStudentArgs {
  id: string | null
  groupId: number
  code: string
  displayName: string
  notes: string | null
  termId: number | null
  pagesBefore: number | null
  startingJuz: number | null
  lines: { label: string; type: LineType; has_done: boolean; done_label: string | null }[]
}

export const upsertStudent = (token: string, a: UpsertStudentArgs) =>
  rpc<{ id: string; code: string; link_token: string; pin: string }>('hf_upsert_student', {
    p_token: token,
    p_id: a.id,
    p_group_id: a.groupId,
    p_code: a.code,
    p_display_name: a.displayName,
    p_notes: a.notes,
    p_term_id: a.termId,
    p_pages_before: a.pagesBefore,
    p_starting_juz: a.startingJuz,
    p_lines: a.lines,
  })

export const setStudentStatus = (token: string, studentId: string, status: 'active' | 'left' | 'archived') =>
  rpc<void>('hf_set_student_status', { p_token: token, p_student_id: studentId, p_status: status })

export const resetPin = (token: string, studentId: string) =>
  rpc<string>('hf_reset_pin', { p_token: token, p_student_id: studentId })

export const deleteStudent = (token: string, studentId: string) =>
  rpc<void>('hf_delete_student', { p_token: token, p_student_id: studentId })

export const exportStudentData = (token: string, studentId: string) =>
  rpc<unknown>('hf_export_student', { p_token: token, p_student_id: studentId })

export interface EnrolmentArgs {
  termId: number
  studentId: string
  pagesBefore: number
  projectedOverride: number | null
  paid: boolean
  exceptionFrom: string | null
  exceptionUntil: string | null
}

export const setEnrolment = (token: string, a: EnrolmentArgs) =>
  rpc<void>('hf_set_enrolment', {
    p_token: token,
    p_term_id: a.termId,
    p_student_id: a.studentId,
    p_pages_before: a.pagesBefore,
    p_projected_override: a.projectedOverride,
    p_paid: a.paid,
    p_exception_from: a.exceptionFrom,
    p_exception_until: a.exceptionUntil,
  })

export const setPaid = (token: string, termId: number, studentId: string, paid: boolean) =>
  rpc<void>('hf_set_paid', { p_token: token, p_term_id: termId, p_student_id: studentId, p_paid: paid })

export const removeEnrolment = (token: string, termId: number, studentId: string) =>
  rpc<void>('hf_remove_enrolment', { p_token: token, p_term_id: termId, p_student_id: studentId })

export const upsertLine = (
  token: string,
  a: { id: string | null; termId: number; studentId: string; label: string; type: LineType; hasDone: boolean; doneLabel: string | null },
) =>
  rpc<string>('hf_upsert_line', {
    p_token: token,
    p_id: a.id,
    p_term_id: a.termId,
    p_student_id: a.studentId,
    p_label: a.label,
    p_type: a.type,
    p_has_done: a.hasDone,
    p_done_label: a.doneLabel,
  })

export const deleteLine = (token: string, lineId: string) => rpc<void>('hf_delete_line', { p_token: token, p_line_id: lineId })

export const reorderLines = (token: string, lineIds: string[]) =>
  rpc<void>('hf_reorder_lines', { p_token: token, p_line_ids: lineIds })

// ---------- Admin: terms, teachers, codes, partners ----------

export const updateTerm = (token: string, termId: number, name: string | null, archived: boolean | null) =>
  rpc<void>('hf_update_term', { p_token: token, p_term_id: termId, p_name: name, p_archived: archived })

export const deleteTerm = (token: string, termId: number) => rpc<void>('hf_delete_term', { p_token: token, p_term_id: termId })

export const updateWeek = (token: string, termId: number, week: number, classDate: string | null, cancelled: boolean | null) =>
  rpc<void>('hf_update_week', {
    p_token: token,
    p_term_id: termId,
    p_week: week,
    p_class_date: classDate,
    p_cancelled: cancelled,
  })

export const upsertTeacher = (
  token: string,
  t: { id: string | null; groupId: number; name: string; initials: string; colour: string | null; studentId: string | null; active: boolean },
) =>
  rpc<string>('hf_upsert_teacher', {
    p_token: token,
    p_id: t.id,
    p_group_id: t.groupId,
    p_name: t.name,
    p_initials: t.initials,
    p_colour: t.colour,
    p_student_id: t.studentId,
    p_active: t.active,
  })

/** Points 45 and 46: the classes a teacher teaches, and admin access as a separate setting. */
export const saveTeacher = (
  token: string,
  t: {
    id: string | null
    groupIds: number[]
    name: string
    initials: string
    colour: string | null
    studentId: string | null
    active: boolean
    isAdmin: boolean
  },
) =>
  rpc<string>('hf_save_teacher', {
    p_token: token,
    p_id: t.id,
    p_group_ids: t.groupIds,
    p_name: t.name,
    p_initials: t.initials,
    p_colour: t.colour,
    p_student_id: t.studentId,
    p_active: t.active,
    p_is_admin: t.isAdmin,
  })

export const deleteTeacher = (token: string, id: string) => rpc<void>('hf_delete_teacher', { p_token: token, p_id: id })

export const setGroupCode = (token: string, groupId: number, code: string) =>
  rpc<void>('hf_set_group_code', { p_token: token, p_group_id: groupId, p_code: code })

export const setAdminCode = (token: string, code: string) =>
  rpc<void>('hf_set_admin_code', { p_token: token, p_code: code })

export interface RevealedCodes {
  admin: string | null
  groups: { group_id: number; name: string; ended_on: string | null; has_code: boolean; code: string | null; updated_at: string | null }[]
}

/** The admin types their code again to see the login codes (hifdh-codes.sql). */
export const revealCodes = (token: string, adminCode: string) =>
  rpc<RevealedCodes>('hf_reveal_codes', { p_token: token, p_admin_code: adminCode })

export const setPairs = (
  token: string,
  termId: number,
  pairs: { pair_number: number; members: { student_id: string; revising: string | null }[] }[],
) => rpc<void>('hf_set_pairs', { p_token: token, p_term_id: termId, p_pairs: pairs })

// ---------- Classes, archive and returning students (hifdh-classes.sql) ----------

export const addClass = (token: string, name: string, code: string | null) =>
  rpc<number>('hf_add_class', { p_token: token, p_name: name, p_code: code })

export const endClass = (token: string, groupId: number, endDate: string) =>
  rpc<void>('hf_end_class', { p_token: token, p_group_id: groupId, p_end_date: endDate })

export const reopenClass = (token: string, groupId: number) =>
  rpc<void>('hf_reopen_class', { p_token: token, p_group_id: groupId })

export const getReturningCandidates = (token: string, termId: number) =>
  rpc<ReturningCandidate[]>('hf_returning_candidates', { p_token: token, p_term_id: termId })

export const bringBackStudents = (
  token: string,
  termId: number,
  students: { student_id: string; pages_before: number; juz: number | null }[],
) => rpc<number>('hf_bring_back_students', { p_token: token, p_term_id: termId, p_students: students })

// ---------- Admin: audit and import ----------

export const getAudit = (token: string, limit: number, studentId: string | null) =>
  rpc<AuditEntry[]>('hf_audit_list', { p_token: token, p_limit: limit, p_student_id: studentId })

export const undoAudit = (token: string, id: number) => rpc<void>('hf_audit_undo', { p_token: token, p_audit_id: id })

export const importTerm = (token: string, payload: unknown) =>
  rpc<Record<string, number>>('hf_import', { p_token: token, p_payload: payload })

// ---------- Students ----------

export const studentOpen = (link: string, pin: string) =>
  rpc<StudentOpenPayload>('hf_student_open', { p_link: link, p_pin: pin })

export const studentSelfCheck = (link: string, pin: string, lineId: string, week: number, checked: boolean) =>
  rpc<void>('hf_student_selfcheck', { p_link: link, p_pin: pin, p_line_id: lineId, p_week: week, p_checked: checked })

// ---------- Class days per group (A11) ----------

export interface PublicGroup {
  id: number
  name: string
  class_days: string | null
  class_time: string | null
}

export const getPublicGroups = () => rpc<PublicGroup[]>('hf_public_groups', {})

export const setGroupSchedule = (token: string, groupId: number, days: string, time: string) =>
  rpc<void>('hf_set_group_schedule', { p_token: token, p_group_id: groupId, p_days: days, p_time: time })

// ---------- Quran map (hifdh-student-view.sql) ----------

export const getMemorised = (token: string, studentId: string) =>
  rpc<number[] | null>('hf_get_memorised', { p_token: token, p_student_id: studentId })

export const setMemorised = (token: string, studentId: string, pages: number[]) =>
  rpc<void>('hf_set_memorised', { p_token: token, p_student_id: studentId, p_pages: pages })

// ---------- Weekly Record and student login (hifdh-weekly-record.sql) ----------

/** A missing function means the SQL for this feature hasn't been run yet. */
export function friendlySqlError(e: unknown, file = 'hifdh-weekly-record.sql'): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (/could not find the function|schema cache|does not exist/i.test(msg)) {
    return `This needs supabase/${file} to be run in Supabase first.`
  }
  return msg || 'Could not save.'
}

export const studentLogin = (who: string, pin: string) => rpc<{ link: string }>('hf_student_login', { p_who: who, p_pin: pin })

export const studentRevision = (link: string, pin: string, lineId: string, week: number, text: string) =>
  rpc<void>('hf_student_revision', { p_link: link, p_pin: pin, p_line_id: lineId, p_week: week, p_text: text })

/** Post-live feedback 1: a teacher who is also a student writes their own revision (hifdh-post-live.sql). */
export const staffOwnRevision = (token: string, lineId: string, week: number, text: string) =>
  rpc<void>('hf_staff_own_revision', { p_token: token, p_line_id: lineId, p_week: week, p_text: text })

/** Feedback 10/12/2026: a teacher or the admin marks a student done for the week (hifdh-week-done.sql). */
export const weekDoneRpcArgs = (token: string, termId: number, studentId: string, week: number, done: boolean) => ({
  p_token: token,
  p_term_id: termId,
  p_student_id: studentId,
  p_week: week,
  p_done: done,
})

export const setWeekNote = (token: string, termId: number, studentId: string, week: number, text: string) =>
  rpc<void>('hf_set_week_note', { p_token: token, p_term_id: termId, p_student_id: studentId, p_week: week, p_text: text })

export const studentSetup = (
  token: string,
  studentId: string,
  termId: number | null,
  overallTarget: string | null,
  weeklyPages: string | null,
) =>
  rpc<void>('hf_student_setup', {
    p_token: token,
    p_student_id: studentId,
    p_term_id: termId,
    p_overall_target: overallTarget,
    p_weekly_pages: weeklyPages,
  })

export const ensureTestsLine = (token: string, termId: number, studentId: string) =>
  rpc<string>('hf_ensure_tests_line', { p_token: token, p_term_id: termId, p_student_id: studentId })

// ---------- User stories 23/12/2026 (hifdh-dec-2026.sql) ----------

export const DEC_SQL = 'hifdh-dec-2026.sql'

/** Point 49: juz complete on the Quran map, and the tests passed in any term. */
export const getJuzDone = (token: string, termId: number) =>
  rpc<{ student_id: string; juz: number[]; passed: string[] }[]>('hf_juz_done', { p_token: token, p_term_id: termId })

/** Point 52: a new term with only the students who are continuing. */
export const startTerm = (
  token: string,
  groupId: number,
  name: string,
  startDate: string,
  copyFrom: number | null,
  students: { student_id: string; pages_before: number; juz: number | null }[],
) =>
  rpc<number>('hf_start_term', {
    p_token: token,
    p_group_id: groupId,
    p_name: name,
    p_start_date: startDate,
    p_copy_from: copyFrom,
    p_students: students,
  })

/** Point 60: returns the number of the week now held on that date. */
export const addReplacement = (token: string, termId: number, week: number, date: string) =>
  rpc<number>('hf_add_replacement', { p_token: token, p_term_id: termId, p_week: week, p_date: date })

export const removeReplacement = (token: string, termId: number, week: number) =>
  rpc<void>('hf_remove_replacement', { p_token: token, p_term_id: termId, p_week: week })

/** Point 53: refused once anything is recorded for the student. */
export const undoAddStudent = (token: string, studentId: string) =>
  rpc<void>('hf_undo_add_student', { p_token: token, p_student_id: studentId })

export const studentPartnerCheck = (link: string, pin: string, termId: number, week: number, iListened: boolean, partnerListened: boolean) =>
  rpc<void>('hf_student_partner_check', {
    p_link: link,
    p_pin: pin,
    p_term_id: termId,
    p_week: week,
    p_i_listened: iListened,
    p_partner_listened: partnerListened,
  })

/** Point 57: no id adds a target; empty text removes it. */
export const studentFocus = (link: string, pin: string, termId: number, week: number, id: string | null, text: string, times: number | null) =>
  rpc<void>('hf_student_focus', { p_link: link, p_pin: pin, p_term_id: termId, p_week: week, p_id: id, p_text: text, p_times: times })

export const getReport = (token: string, termId: number) =>
  rpc<{ body: ReportBody | null; previous: ReportBody | null }>('hf_get_report', { p_token: token, p_term_id: termId })

export const saveReport = (token: string, termId: number, body: ReportBody) =>
  rpc<void>('hf_save_report', { p_token: token, p_term_id: termId, p_body: body })

export const getPublicCalendar = () => rpc<PublicCalendar>('hf_public_calendar', {})

export const getBreaks = (token: string) => rpc<Break[]>('hf_admin_breaks', { p_token: token })

export const saveBreak = (token: string, id: number | null, name: string, start: string, end: string) =>
  rpc<void>('hf_save_break', { p_token: token, p_id: id, p_name: name, p_start: start, p_end: end })

export const deleteBreak = (token: string, id: number) => rpc<void>('hf_delete_break', { p_token: token, p_id: id })

export const getPublicCourses = () => rpc<Course[]>('hf_public_courses', {})

export const getCourses = (token: string) => rpc<Course[]>('hf_admin_courses', { p_token: token })

export const saveCourse = (token: string, c: Omit<Course, 'id'> & { id: number | null }) =>
  rpc<void>('hf_save_course', {
    p_token: token,
    p_id: c.id,
    p_name: c.name,
    p_summary: c.summary ?? '',
    p_schedule: c.schedule ?? '',
    p_status: c.status,
    p_shown: c.shown,
  })

export const deleteCourse = (token: string, id: number) => rpc<void>('hf_delete_course', { p_token: token, p_id: id })
