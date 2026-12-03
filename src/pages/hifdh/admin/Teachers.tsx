import { useCallback, useEffect, useState } from 'react'
import AdminGuard from '../../../components/AdminGuard'
import { ErrorBanner, SuccessBanner } from '../../../components/LoadingAndEmpty'
import { useAuth } from '../../../context/AuthContext'
import { deleteTeacher, friendlySqlError, getAdminStudents, saveTeacher } from '../../../hifdh/api'
import { compareNames } from '../../../hifdh/rules'
import { useTerm } from '../../../hifdh/TermContext'
import type { AdminStudent, Teacher } from '../../../hifdh/types'
import { Dialog, Icon } from '../../../ui'

interface Form {
  id: string | null
  groupIds: number[]
  name: string
  initials: string
  colour: string
  studentId: string
  active: boolean
  isAdmin: boolean
}

const blank = (groupId: number | undefined): Form => ({
  id: null,
  groupIds: groupId ? [groupId] : [],
  name: '',
  initials: '',
  colour: '',
  studentId: '',
  active: true,
  isAdmin: false,
})

const classesOf = (t: Teacher) => (t.group_ids && t.group_ids.length ? t.group_ids : [t.group_id])

/**
 * A6 with points 45 and 46 (30/11/2026): teachers with their initials and
 * the class or classes they teach. The list shows only the teachers of the
 * class selected at the top. A teacher added here gets teacher access only;
 * admin access is a separate, deliberate setting.
 *
 * Post-live feedback 6: the list comes first, and Add / Edit open in a
 * pop-up over it instead of a form at the top of the page.
 */
export default function Teachers() {
  const { session } = useAuth()
  const { boot, groups, group, reloadBoot, reloadTerm } = useTerm()
  const [form, setForm] = useState<Form>(() => blank(group?.id))
  const [formOpen, setFormOpen] = useState(false)
  const closeForm = useCallback(() => {
    setFormOpen(false)
    setError(null)
  }, [])
  const [students, setStudents] = useState<AdminStudent[]>([])
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const studentGroup = form.groupIds[0] ?? group?.id ?? 0

  // A new form follows the class chosen at the top.
  useEffect(() => {
    setForm((f) => (f.id || f.name ? f : blank(group?.id)))
  }, [group?.id])

  function openAdd() {
    setMessage(null)
    setError(null)
    setForm(blank(group?.id))
    setFormOpen(true)
  }

  useEffect(() => {
    if (!session || !studentGroup) return
    getAdminStudents(session.token, studentGroup).then(setStudents).catch(() => setStudents([]))
  }, [session, studentGroup])

  function toggleClass(id: number) {
    setForm((f) => ({ ...f, groupIds: f.groupIds.includes(id) ? f.groupIds.filter((g) => g !== id) : [...f.groupIds, id] }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!session) return
    setError(null)
    setMessage(null)
    if (form.groupIds.length === 0) {
      setError('Tick at least one class this teacher teaches.')
      return
    }
    try {
      await saveTeacher(session.token, {
        id: form.id,
        groupIds: form.groupIds,
        name: form.name,
        initials: form.initials,
        colour: form.colour || null,
        studentId: form.studentId || null,
        active: form.active,
        isAdmin: form.isAdmin,
      })
      setMessage(
        form.id
          ? 'Teacher updated.'
          : `${form.name} added with teacher access. They log in with their class code and pick their name.`,
      )
      setForm(blank(group?.id))
      setFormOpen(false)
      await reloadBoot()
      await reloadTerm()
    } catch (err) {
      setError(friendlySqlError(err, 'hifdh-classes.sql'))
    }
  }

  const teachers = [...(boot?.teachers ?? [])]
    .filter((t) => !group || classesOf(t).includes(group.id))
    .sort((a, b) => compareNames(a.name, b.name))
  const nameOf = (id: number) => groups.find((g) => g.id === id)?.name ?? ''

  return (
    <AdminGuard>
      <div className="card">
        <div className="flex gap-2 flex-wrap" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="mt-0" style={{ marginBottom: 0 }}>
            {group ? `${group.name} teachers` : 'Teachers'}
          </h2>
          <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
            <Icon name="plus" /> Add a teacher
          </button>
        </div>
        {message && <SuccessBanner text={message} />}
        <p className="field-hint">
          Showing the teachers of the class selected at the top. Choose another class there to see its teachers.
        </p>
        {teachers.length === 0 ? (
          <p className="muted">No teachers in this class yet.</p>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Initials</th>
                  <th>Classes</th>
                  <th>Access</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {teachers.map((t: Teacher) => (
                  <tr key={t.id}>
                    <td>
                      {t.colour && <span className="rec-dot" style={{ display: 'inline-block', background: t.colour, marginRight: 6 }} />}
                      <span className="teacher-name">{t.name}</span>
                    </td>
                    <td>{t.initials}</td>
                    <td>{classesOf(t).map(nameOf).filter(Boolean).join(', ')}</td>
                    <td>{t.is_admin ? <span className="pill pill-accent">Admin</span> : 'Teacher'}</td>
                    <td>{t.active ? 'Active' : 'Inactive'}</td>
                    <td>
                      <div className="flex gap-1">
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setMessage(null)
                            setError(null)
                            setForm({
                              id: t.id,
                              groupIds: classesOf(t),
                              name: t.name,
                              initials: t.initials,
                              colour: t.colour ?? '',
                              studentId: t.student_id ?? '',
                              active: t.active,
                              isAdmin: !!t.is_admin,
                            })
                            setFormOpen(true)
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={async () => {
                            if (!session || !window.confirm(`Remove ${t.name}? Results they recorded keep their initials.`)) return
                            await deleteTeacher(session.token, t.id)
                            await reloadBoot()
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formOpen && (
        <Dialog title={form.id ? `Edit ${form.name || 'teacher'}` : 'Add a teacher'} onClose={closeForm} wide>
          <form onSubmit={submit}>
            <div className="flex gap-3 flex-wrap">
              <div className="field" style={{ flex: 2, minWidth: 180 }}>
                <label htmlFor="t-name">Name</label>
                <input id="t-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="field" style={{ width: 100 }}>
                <label htmlFor="t-init">Initials</label>
                <input
                  id="t-init"
                  value={form.initials}
                  maxLength={4}
                  onChange={(e) => setForm({ ...form, initials: e.target.value.toUpperCase() })}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="t-colour">Colour flag</label>
                <input id="t-colour" type="color" value={form.colour || '#1d7a3e'} onChange={(e) => setForm({ ...form, colour: e.target.value })} />
              </div>
            </div>

            <fieldset className="field" style={{ border: 0, padding: 0, margin: '0 0 1rem' }}>
              <legend className="lab" style={{ fontWeight: 600, marginBottom: 6 }}>
                Classes they teach
              </legend>
              <div className="flex gap-3 flex-wrap">
                {groups.map((g) => (
                  <label key={g.id} className="tick-box">
                    <input type="checkbox" checked={form.groupIds.includes(g.id)} onChange={() => toggleClass(g.id)} />
                    <span>
                      {g.name}
                      {g.ended_on ? ' (ended)' : ''}
                    </span>
                  </label>
                ))}
              </div>
              <p className="field-hint">They see only these classes. With more than one, they choose which class to enter at the top.</p>
            </fieldset>

            <div className="field">
              <label htmlFor="t-student">Also a student? (their own revision lines)</label>
              <select id="t-student" value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                <option value="">No</option>
                {students
                  .filter((s) => s.status !== 'archived')
                  .sort((a, b) => compareNames(a.display_name, b.display_name))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.display_name} ({s.code})
                    </option>
                  ))}
              </select>
              <p className="field-hint">Their name is shown in green on the Overview.</p>
            </div>
            <label className="tick-box" style={{ marginBottom: 8 }}>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
              <span>Active (shown on the login list)</span>
            </label>

            <details style={{ margin: '0.5rem 0 1rem' }} open={form.isAdmin}>
              <summary className="muted small">Admin access (only for the course lead)</summary>
              <label className="tick-box" style={{ marginTop: 8 }}>
                <input type="checkbox" checked={form.isAdmin} onChange={(e) => setForm({ ...form, isAdmin: e.target.checked })} />
                <span>Give admin access: they can be picked after the admin code and see every class and admin page</span>
              </label>
              <p className="field-hint">Leave this off for teachers. Without it, a teacher can never open the admin pages.</p>
            </details>

            {error && <ErrorBanner text={error} />}
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary">
                {form.id ? 'Save' : 'Add teacher'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={closeForm}>
                Cancel
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </AdminGuard>
  )
}
