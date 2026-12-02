import { useState, type FormEvent } from 'react'
import { Briefcase, ClipboardList, ExternalLink, FileText, Pencil, ShieldOff, ShieldCheck, Trash2, UserCog, Bookmark } from 'lucide-react'
import { useAdmin, useAsync } from './hooks'
import { db, embedCount, errorMessage, fetchAuthInfo, formatDate, formatDateTime, invokeAdminUsers, one, openResumeFile, roleLabel, safeUrl } from './lib'
import type { AuthInfo, CountEmbed, Job, Profile, Resume } from './types'
import { Avatar, Badge, DetailGrid, Drawer, ErrorBox, JobStatusBadge, LongText, RoleBadge } from '../dashboard/ui'
import { ApplicationStatusBadge } from '../dashboard/status'

type Detail = {
  profile: Profile
  auth: AuthInfo | null
  counts: { jobs: number; applications: number; resumes: number; saved: number }
  jobs: (Pick<Job, 'id' | 'title' | 'status' | 'created_at'> & { applications: CountEmbed })[]
  applications: { id: string; status: string | null; applied_at: string; job: { id: string; title: string; company: string } | null }[]
  saved: { job_id: string; created_at: string; job: { id: string; title: string; company: string; status: string } | null }[]
  resumes: Resume[]
}

const EDITABLE_COMMON = ['full_name', 'phone', 'location', 'profile_photo_url'] as const
const EDITABLE_APPLICANT = ['headline', 'education', 'skills', 'experience'] as const
const EDITABLE_RECRUITER = ['company_name', 'designation', 'company_location', 'company_website', 'company_logo_url', 'company_description'] as const
const URL_FIELDS = new Set(['profile_photo_url', 'company_website', 'company_logo_url'])
const LABELS: Record<string, string> = {
  full_name: 'Full name', phone: 'Phone', location: 'Location', profile_photo_url: 'Profile photo URL',
  headline: 'Headline', education: 'Education', skills: 'Skills', experience: 'Experience',
  company_name: 'Company name', designation: 'Designation', company_location: 'Company location',
  company_website: 'Company website', company_logo_url: 'Company logo URL', company_description: 'Company description',
}
const LONG = new Set(['education', 'skills', 'experience', 'company_description'])

async function loadDetail(id: string): Promise<Detail> {
  const client = db()
  const { data: profile, error } = await client.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!profile) throw new Error('This user profile no longer exists or you are not authorized to view it.')

  const [authMap, jobs, apps, saved, resumes] = await Promise.all([
    fetchAuthInfo([id]),
    client.from('jobs').select('id, title, status, created_at, applications(count)', { count: 'exact' }).eq('recruiter_id', id).order('created_at', { ascending: false }).limit(10),
    client.from('applications').select('id, status, applied_at, job:jobs(id, title, company)', { count: 'exact' }).eq('employee_id', id).order('applied_at', { ascending: false }).limit(10),
    client.from('saved_jobs').select('job_id, created_at, job:jobs(id, title, company, status)', { count: 'exact' }).eq('employee_id', id).order('created_at', { ascending: false }).limit(10),
    client.from('resumes').select('id, employee_id, file_name, storage_path, created_at', { count: 'exact' }).eq('employee_id', id).order('created_at', { ascending: false }),
  ])
  for (const r of [jobs, apps, saved, resumes]) if (r.error) throw r.error

  return {
    profile: profile as Profile,
    auth: authMap.get(id) ?? null,
    counts: { jobs: jobs.count ?? 0, applications: apps.count ?? 0, resumes: resumes.count ?? 0, saved: saved.count ?? 0 },
    jobs: (jobs.data ?? []) as Detail['jobs'],
    applications: (apps.data ?? []).map((a) => ({ ...a, job: one(a.job) })) as Detail['applications'],
    saved: (saved.data ?? []).map((s) => ({ ...s, job: one(s.job) })) as Detail['saved'],
    resumes: (resumes.data ?? []) as Resume[],
  }
}

export function UserDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const admin = useAdmin()
  const { data, loading, error, reload } = useAsync(() => loadDetail(id), [id, admin.refreshKey])
  const [tab, setTab] = useState<'profile' | 'activity'>('profile')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [roleDraft, setRoleDraft] = useState('')
  const [openingResume, setOpeningResume] = useState<string | null>(null)

  const p = data?.profile
  const isSelf = id === admin.me.id
  const suspended = !!p?.is_suspended

  const afterChange = (message: string) => {
    admin.toast(message, 'success')
    admin.notifyChanged()
    reload()
  }

  const saveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!p) return
    const form = new FormData(e.currentTarget)
    const fields = [...EDITABLE_COMMON, ...(p.role === 'recruiter' ? EDITABLE_RECRUITER : p.role === 'employee' ? EDITABLE_APPLICANT : [])]
    const update: Record<string, string | null> = {}
    for (const f of fields) {
      const v = String(form.get(f) ?? '').trim()
      if (URL_FIELDS.has(f) && v && !safeUrl(v)) { admin.toast(`${LABELS[f]} must be a valid http(s) URL.`, 'error'); return }
      if (v.length > (LONG.has(f) ? 5000 : 300)) { admin.toast(`${LABELS[f]} is too long.`, 'error'); return }
      update[f] = v || null
    }
    if (!update.full_name || update.full_name.length < 2) { admin.toast('Full name must be at least 2 characters.', 'error'); return }
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { data: saved, error: saveError } = await db().from('profiles').update(update).eq('id', p.id).select('id').maybeSingle()
      if (saveError) throw saveError
      if (!saved) throw new Error('The update was not permitted. Check that the admin migration is applied.')
      setEditing(false)
      afterChange('Profile updated.')
    } catch (err) {
      admin.toast(`Could not update profile: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const changeRole = async () => {
    if (!p || !roleDraft || roleDraft === p.role) return
    const toAdmin = roleDraft === 'admin'
    const { confirmed } = await admin.confirm({
      title: 'Change user role',
      message: `Change ${p.full_name || 'this user'} from ${roleLabel(p.role)} to ${roleLabel(roleDraft)}? ${toAdmin ? 'Administrators get full access to all platform data.' : 'Their dashboard and permissions will change on next sign-in.'} Existing jobs, applications and resumes are kept.`,
      confirmLabel: 'Change role',
      danger: toAdmin || p.role === 'admin',
      requireText: toAdmin ? 'MAKE ADMIN' : undefined,
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const { data: saved, error: roleError } = await db().from('profiles').update({ role: roleDraft }).eq('id', p.id).select('role').maybeSingle()
      if (roleError) throw roleError
      if (!saved) throw new Error('The role change was not permitted.')
      setRoleDraft('')
      afterChange(`Role changed to ${roleLabel(roleDraft)}.`)
    } catch (err) {
      admin.toast(`Could not change role: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const toggleSuspension = async () => {
    if (!p) return
    const suspend = !suspended
    const { confirmed, input } = await admin.confirm(suspend ? {
      title: 'Suspend account',
      message: `Suspend ${p.full_name || 'this user'}? They will be blocked from signing in (when the admin-users Edge Function is deployed) and from the app. Their jobs, applications and resumes are kept.`,
      confirmLabel: 'Suspend account',
      danger: true,
      inputLabel: 'Reason (optional, visible to admins only)',
    } : {
      title: 'Restore account',
      message: `Restore ${p.full_name || 'this user'}? They will be able to sign in again.`,
      confirmLabel: 'Restore account',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const result = await invokeAdminUsers({ action: suspend ? 'suspend' : 'restore', userId: p.id, reason: input })
      if (result.ok) {
        afterChange(suspend ? 'Account suspended. Sign-in is blocked in Supabase Auth.' : 'Account restored. Sign-in is allowed again.')
        return
      }
      if (!result.unreachable) throw new Error(result.message)
      // Fallback: profile flag only (enforced by the app login and is_admin()).
      const { data: saved, error: flagError } = await db().from('profiles')
        .update({ is_suspended: suspend, suspended_reason: suspend ? (input || null) : null })
        .eq('id', p.id).select('id').maybeSingle()
      if (flagError) throw flagError
      if (!saved) throw new Error('The change was not permitted.')
      admin.notifyChanged(); reload()
      admin.toast(
        suspend
          ? 'Profile marked as suspended. The app now refuses this account at login, but Supabase Auth sign-in is NOT blocked until you deploy the admin-users Edge Function.'
          : 'Profile suspension flag cleared. (Edge Function not deployed, so no Auth-level change was needed or made.)',
        'info',
      )
    } catch (err) {
      admin.toast(`Could not update account status: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const deleteUser = async () => {
    if (!p || !data) return
    const { confirmed } = await admin.confirm({
      title: 'Permanently delete account',
      message: `This permanently deletes ${p.full_name || 'this user'}'s login and profile, plus their saved-job bookmarks and notifications. It cannot be undone.`,
      confirmLabel: 'Delete permanently',
      danger: true,
      requireText: 'DELETE',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await admin.ensureAdmin()
      const result = await invokeAdminUsers({ action: 'delete', userId: p.id })
      if (!result.ok) throw new Error(result.unreachable ? 'Account deletion requires the admin-users Edge Function. Deploy it first (see ADMIN_SETUP.md).' : result.message)
      admin.toast('Account deleted.', 'success')
      admin.notifyChanged()
      onClose()
    } catch (err) {
      admin.toast(`Could not delete account: ${errorMessage(err)}`, 'error')
    } finally { setBusy(false) }
  }

  const viewResume = async (r: Resume) => {
    setOpeningResume(r.id)
    try { await openResumeFile(r) } catch (err) { admin.toast(errorMessage(err), 'error') } finally { setOpeningResume(null) }
  }

  const editableFields = p ? [...EDITABLE_COMMON, ...(p.role === 'recruiter' ? EDITABLE_RECRUITER : p.role === 'employee' ? EDITABLE_APPLICANT : [])] : []
  const hasHistory = data ? data.counts.jobs + data.counts.applications + data.counts.resumes > 0 : true

  return (
    <Drawer
      open
      onClose={onClose}
      title={p ? (p.full_name || 'Unnamed user') : 'User details'}
      subtitle={p && <span className="adm-inline-badges"><RoleBadge role={p.role} />{suspended && <Badge tone="red">Suspended</Badge>}{isSelf && <Badge tone="blue">You</Badge>}</span>}
    >
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /><span className="adm-skel" /></div>}
      {p && data && (
        <>
          <div className="adm-profile-head">
            <Avatar name={p.full_name} url={p.role === 'recruiter' ? (p.company_logo_url || p.profile_photo_url) : p.profile_photo_url} size={52} />
            <div>
              <strong>{p.full_name || 'Unnamed user'}</strong>
              <span>{data.auth?.email ?? 'Email unavailable'}</span>
              <span className="adm-muted adm-small">Joined {formatDate(p.created_at)} · Last sign-in {formatDateTime(data.auth?.last_sign_in_at)}</span>
            </div>
          </div>

          {suspended && (
            <div className="adm-callout adm-callout-red">
              <ShieldOff size={16} />
              <span>Suspended {formatDateTime(p.suspended_at)}{p.suspended_reason ? ` — ${p.suspended_reason}` : ''}. {data.auth?.banned_until ? 'Auth sign-in is blocked.' : 'Auth-level ban not detected.'}</span>
            </div>
          )}

          <div className="adm-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'is-active' : ''} onClick={() => setTab('profile')}>Profile</button>
            <button type="button" role="tab" aria-selected={tab === 'activity'} className={tab === 'activity' ? 'is-active' : ''} onClick={() => setTab('activity')}>
              Activity <span className="adm-muted">({data.counts.jobs + data.counts.applications + data.counts.saved + data.counts.resumes})</span>
            </button>
          </div>

          {tab === 'profile' && !editing && (
            <>
              <h3 className="adm-h3">Personal</h3>
              <DetailGrid items={[
                ['Email', data.auth?.email],
                ['Email verified', data.auth ? (data.auth.email_confirmed_at ? formatDate(data.auth.email_confirmed_at) : 'Not verified') : null],
                ['Phone', p.phone],
                ['Location', p.location],
                ['User ID', <code className="adm-code">{p.id}</code>],
              ]} />
              {p.role === 'employee' && (
                <>
                  <h3 className="adm-h3">Career</h3>
                  <DetailGrid items={[['Headline', p.headline]]} />
                  <h4 className="adm-h4">Skills</h4><LongText value={p.skills} />
                  <h4 className="adm-h4">Education</h4><LongText value={p.education} />
                  <h4 className="adm-h4">Experience</h4><LongText value={p.experience} />
                </>
              )}
              {p.role === 'recruiter' && (
                <>
                  <h3 className="adm-h3">Company</h3>
                  <DetailGrid items={[
                    ['Company', p.company_name],
                    ['Designation', p.designation],
                    ['Company location', p.company_location],
                    ['Website', safeUrl(p.company_website) ? <a href={safeUrl(p.company_website)!} target="_blank" rel="noopener noreferrer nofollow">{p.company_website} <ExternalLink size={12} /></a> : p.company_website],
                  ]} />
                  <h4 className="adm-h4">Description</h4><LongText value={p.company_description} />
                </>
              )}
              <div className="adm-btn-row">
                <button type="button" className="adm-btn" onClick={() => setEditing(true)}><Pencil size={14} /> Edit profile</button>
              </div>
            </>
          )}

          {tab === 'profile' && editing && (
            <form className="adm-form" onSubmit={saveProfile}>
              <div className="adm-form-grid">
                {editableFields.map((f) => (
                  <label key={f} className={`adm-field ${LONG.has(f) ? 'adm-field-full' : ''}`}>
                    <span>{LABELS[f]}{f === 'full_name' ? ' *' : ''}</span>
                    {LONG.has(f)
                      ? <textarea name={f} rows={3} defaultValue={(p[f] as string | null) ?? ''} maxLength={5000} />
                      : <input name={f} type={URL_FIELDS.has(f) ? 'url' : f === 'phone' ? 'tel' : 'text'} defaultValue={(p[f] as string | null) ?? ''} maxLength={300} required={f === 'full_name'} />}
                  </label>
                ))}
              </div>
              <div className="adm-btn-row">
                <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
                <button type="button" className="adm-btn" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
              </div>
            </form>
          )}

          {tab === 'activity' && (
            <div className="adm-activity">
              {(p.role === 'recruiter' || data.counts.jobs > 0) && (
                <section>
                  <div className="adm-section-row">
                    <h3 className="adm-h3"><Briefcase size={15} /> Jobs posted ({data.counts.jobs})</h3>
                    {data.counts.jobs > 0 && <button type="button" className="adm-link" onClick={() => admin.navigate('jobs', { recruiterId: p.id, recruiterLabel: p.full_name || p.company_name || 'Recruiter' })}>View all</button>}
                  </div>
                  {data.jobs.length === 0 ? <p className="adm-muted adm-small">No jobs posted.</p> : (
                    <ul className="adm-mini-list">
                      {data.jobs.map((j) => (
                        <li key={j.id}>
                          <button type="button" className="adm-link" onClick={() => admin.openJob(j.id)}>{j.title}</button>
                          <span className="adm-mini-meta"><JobStatusBadge status={j.status} /> {embedCount(j.applications)} applicants · {formatDate(j.created_at)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {data.counts.jobs > 0 && <button type="button" className="adm-link adm-small" onClick={() => admin.navigate('applications', { recruiterId: p.id, recruiterLabel: p.full_name || 'Recruiter' })}>View applications received →</button>}
                </section>
              )}
              {(p.role === 'employee' || data.counts.applications > 0) && (
                <>
                  <section>
                    <div className="adm-section-row">
                      <h3 className="adm-h3"><ClipboardList size={15} /> Applications ({data.counts.applications})</h3>
                      {data.counts.applications > 0 && <button type="button" className="adm-link" onClick={() => admin.navigate('applications', { employeeId: p.id, employeeLabel: p.full_name || 'Applicant' })}>View all</button>}
                    </div>
                    {data.applications.length === 0 ? <p className="adm-muted adm-small">No applications yet.</p> : (
                      <ul className="adm-mini-list">
                        {data.applications.map((a) => (
                          <li key={a.id}>
                            {a.job ? <button type="button" className="adm-link" onClick={() => admin.openJob(a.job!.id)}>{a.job.title}</button> : <span className="adm-muted">Job unavailable</span>}
                            <span className="adm-mini-meta"><ApplicationStatusBadge status={a.status} /> {a.job?.company} · {formatDate(a.applied_at)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                  <section>
                    <h3 className="adm-h3"><Bookmark size={15} /> Saved jobs ({data.counts.saved})</h3>
                    {data.saved.length === 0 ? <p className="adm-muted adm-small">No saved jobs.</p> : (
                      <ul className="adm-mini-list">
                        {data.saved.map((s) => (
                          <li key={s.job_id}>
                            {s.job ? <button type="button" className="adm-link" onClick={() => admin.openJob(s.job!.id)}>{s.job.title}</button> : <span className="adm-muted">Job unavailable</span>}
                            <span className="adm-mini-meta">{s.job && <JobStatusBadge status={s.job.status} />} saved {formatDate(s.created_at)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                  <section>
                    <h3 className="adm-h3"><FileText size={15} /> Resumes ({data.counts.resumes})</h3>
                    {data.resumes.length === 0 ? <p className="adm-muted adm-small">No resumes uploaded.</p> : (
                      <ul className="adm-mini-list">
                        {data.resumes.map((r, i) => (
                          <li key={r.id}>
                            <button type="button" className="adm-link" disabled={openingResume === r.id} onClick={() => void viewResume(r)}>{openingResume === r.id ? 'Opening…' : r.file_name}</button>
                            <span className="adm-mini-meta">{i === 0 && <Badge tone="green">Current</Badge>} uploaded {formatDate(r.created_at)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          <section className="adm-danger-zone">
            <h3 className="adm-h3"><UserCog size={15} /> Account administration</h3>
            {isSelf ? (
              <p className="adm-muted adm-small">You cannot change your own role, suspend, or delete your own account. Ask another administrator.</p>
            ) : (
              <>
                <div className="adm-role-row">
                  <label className="adm-field-inline">
                    <span>Role</span>
                    <select value={roleDraft || p.role} onChange={(e) => setRoleDraft(e.target.value)} disabled={busy}>
                      <option value="employee">Applicant</option>
                      <option value="recruiter">Recruiter</option>
                      <option value="admin">Admin</option>
                    </select>
                  </label>
                  <button type="button" className="adm-btn" disabled={busy || !roleDraft || roleDraft === p.role} onClick={() => void changeRole()}>Apply role</button>
                </div>
                <div className="adm-btn-row">
                  <button type="button" className={`adm-btn ${suspended ? 'adm-btn-primary' : 'adm-btn-warn'}`} disabled={busy} onClick={() => void toggleSuspension()}>
                    {suspended ? <><ShieldCheck size={14} /> Restore account</> : <><ShieldOff size={14} /> Suspend account</>}
                  </button>
                  <button type="button" className="adm-btn adm-btn-danger" disabled={busy || hasHistory || p.role === 'admin'} onClick={() => void deleteUser()}>
                    <Trash2 size={14} /> Delete account
                  </button>
                </div>
                {(hasHistory || p.role === 'admin') && (
                  <p className="adm-muted adm-small">
                    {p.role === 'admin'
                      ? 'Change this administrator to another role before deleting.'
                      : 'Deletion is disabled because this account has jobs, applications or resumes. Suspend it instead so platform history is preserved.'}
                  </p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </Drawer>
  )
}
