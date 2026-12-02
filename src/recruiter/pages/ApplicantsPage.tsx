import { useState } from 'react'
import { CalendarPlus, Eye, FileText, FileX, Star, StarOff, Users } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, db, endOfDayIso, errorMessage, formatDate, one, startOfDayIso } from '../../dashboard/lib'
import { Avatar, DateInput, EmptyState, ErrorBox, FilterChip, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import type { ApplicationRow, RecruiterParams } from '../types'
import { APP_STATUSES, APP_STATUS_META, ApplicationStatusBadge, setApplicationStatus } from '../workflow'

const clip = (v: string | null | undefined, n = 60) => (v && v.length > n ? `${v.slice(0, n)}…` : v || '')

export function ApplicantsPage({ params, mode }: { params: RecruiterParams; mode: 'all' | 'shortlisted' }) {
  const r = useRecruiter()
  const pageSize = r.prefs.pageSize
  const [search, setSearch] = useState('')
  const [jobId, setJobId] = useState(params.jobId ?? 'all')
  const [status, setStatus] = useState(mode === 'shortlisted' ? 'shortlisted' : 'all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [asc, setAsc] = useState(false)
  const [page, setPage] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const term = useDebounced(search)

  const jobs = useAsync(async () => {
    const { data, error } = await db().from('jobs').select('id, title, status').eq('recruiter_id', r.me.id).order('created_at', { ascending: false }).limit(300)
    if (error) throw error
    return data ?? []
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    const nameFilter = cleanSearch(term)
    let q = db().from('applications').select(
      `id, status, applied_at, resume_id,
       job:jobs!inner(id, title, company, recruiter_id),
       applicant:profiles${nameFilter ? '!inner' : ''}(id, full_name, phone, location, headline, skills, experience, education, profile_photo_url),
       resume:resumes(id, file_name, created_at)`,
      { count: 'exact' },
    ).eq('job.recruiter_id', r.me.id)
    if (jobId !== 'all') q = q.eq('job_id', jobId)
    if (status === 'shortlist+interview') q = q.in('status', ['shortlisted', 'interview'])
    else if (status !== 'all') q = q.eq('status', status)
    if (nameFilter) q = q.ilike('applicant.full_name', `%${nameFilter}%`)
    if (from) q = q.gte('applied_at', startOfDayIso(from))
    if (to) q = q.lte('applied_at', endOfDayIso(to))
    const { data: rows, count, error: e } = await q.order('applied_at', { ascending: asc }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return {
      rows: (rows ?? []).map((a) => ({ ...a, job: one(a.job), applicant: one(a.applicant), resume: one(a.resume) })) as ApplicationRow[],
      total: count ?? 0,
    }
  }, [term, jobId, status, from, to, asc, page, pageSize, r.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const quick = async (a: ApplicationRow, next: 'shortlisted' | 'reviewed') => {
    if (busyId) return
    setBusyId(a.id)
    try {
      await r.ensureRecruiter()
      await setApplicationStatus(a.id, next)
      r.toast(next === 'shortlisted' ? `${a.applicant?.full_name || 'Applicant'} shortlisted and notified.` : 'Removed from shortlist.', 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not update: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  const statusOptions = mode === 'shortlisted'
    ? [{ value: 'shortlisted', label: 'Shortlisted' }, { value: 'shortlist+interview', label: 'Shortlisted + interview stage' }]
    : [{ value: 'all', label: 'All statuses' }, ...APP_STATUSES.map((s) => ({ value: s, label: APP_STATUS_META[s].label }))]
  const jobOptions = [{ value: 'all', label: 'All my jobs' }, ...(jobs.data ?? []).map((j) => ({ value: j.id as string, label: `${j.title as string}${j.status !== 'active' ? ` (${j.status as string})` : ''}` }))]
  if (params.jobId && !jobOptions.some((o) => o.value === params.jobId)) jobOptions.push({ value: params.jobId, label: params.jobLabel ?? 'Selected job' })

  return (
    <>
      <PageHeader
        title={mode === 'shortlisted' ? 'Shortlisted candidates' : 'Applicants'}
        description={mode === 'shortlisted' ? 'Candidates you have shortlisted. Schedule interviews or make a decision from here.' : 'Everyone who applied to your jobs. Click a row to review the profile, resume and history.'}
      />
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search by applicant name" value={search} onChange={reset(setSearch)} placeholder="Applicant name…" />
          <FilterSelect label="Job" value={jobId} onChange={reset(setJobId)} options={jobOptions} />
          <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={statusOptions} />
          <DateInput label="Applied from" value={from} onChange={reset(setFrom)} max={to || undefined} />
          <DateInput label="to" value={to} onChange={reset(setTo)} min={from || undefined} />
          <FilterSelect label="Sort" value={asc ? 'oldest' : 'newest'} onChange={(v) => reset(setAsc)(v === 'oldest')} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
        </Toolbar>
        {jobId !== 'all' && params.jobId === jobId && (
          <div className="adm-chips"><FilterChip label={`Job: ${params.jobLabel ?? 'selected'}`} onClear={() => reset(setJobId)('all')} /></div>
        )}
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Applicant</th><th className="adm-hide-sm">Job</th><th className="adm-hide-lg">Skills</th><th className="adm-hide-md">Applied</th><th>Status</th><th className="adm-hide-md">Resume</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={7} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((a) => {
                    const p = a.applicant
                    const canShortlist = a.status === 'submitted' || a.status === 'reviewed'
                    const isShortlisted = a.status === 'shortlisted'
                    const final = a.status === 'hired' || a.status === 'rejected'
                    return (
                      <tr key={a.id} className="adm-row-link" tabIndex={0} onClick={() => r.openApplication(a.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) r.openApplication(a.id) }}>
                        <td>
                          <div className="adm-cell-user">
                            <Avatar name={p?.full_name} url={p?.profile_photo_url} size={30} />
                            <div>
                              <strong>{p?.full_name || 'Applicant'}</strong>
                              <span className="adm-cell-sub">{[p?.headline, p?.location].filter(Boolean).join(' · ') || 'Profile incomplete'}</span>
                              <span className="adm-cell-sub adm-only-sm">{a.job?.title}</span>
                            </div>
                          </div>
                        </td>
                        <td className="adm-hide-sm"><span className="adm-ellipsis">{a.job?.title}</span></td>
                        <td className="adm-hide-lg adm-clip">{clip(p?.skills) || <span className="adm-muted">—</span>}</td>
                        <td className="adm-hide-md adm-nowrap">{formatDate(a.applied_at)}</td>
                        <td><ApplicationStatusBadge status={a.status} /></td>
                        <td className="adm-hide-md">
                          {a.resume ? <span className="adm-resume-yes" title={a.resume.file_name}><FileText size={14} /> Attached</span>
                            : a.resume_id ? <span className="adm-muted" title="The attached resume is no longer available"><FileX size={14} className="adm-inline-icon" />Unavailable</span>
                            : <span className="adm-muted"><FileX size={14} className="adm-inline-icon" />None</span>}
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div className="adm-row-actions">
                            {canShortlist && <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === a.id} onClick={() => void quick(a, 'shortlisted')} aria-label={`Shortlist ${p?.full_name || 'applicant'}`}><Star size={13} /> <span className="adm-hide-sm">Shortlist</span></button>}
                            {isShortlisted && <button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" disabled={busyId === a.id} onClick={() => void quick(a, 'reviewed')} title="Remove from shortlist" aria-label={`Remove ${p?.full_name || 'applicant'} from shortlist`}><StarOff size={13} /></button>}
                            {isShortlisted && !final && <button type="button" className="adm-btn adm-btn-sm adm-hide-sm" onClick={() => r.openInterviewForm({ applicationId: a.id, applicantName: p?.full_name || 'Applicant', jobTitle: a.job?.title ?? 'Job' })}><CalendarPlus size={13} /> Interview</button>}
                            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Open" aria-label={`Open application from ${p?.full_name || 'applicant'}`} onClick={() => r.openApplication(a.id)}><Eye size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && (
              <EmptyState
                icon={mode === 'shortlisted' ? <Star size={20} /> : <Users size={20} />}
                title={mode === 'shortlisted' ? 'No shortlisted candidates' : 'No applicants found'}
                message={mode === 'shortlisted' ? 'Shortlist applicants from the Applicants page to see them here.' : (term || jobId !== 'all' || status !== 'all' || from || to) ? 'Try clearing some filters.' : 'Applications to your active jobs will appear here.'}
                action={mode === 'shortlisted' ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => r.navigate('applicants')}>Review applicants</button> : undefined}
              />
            )}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
