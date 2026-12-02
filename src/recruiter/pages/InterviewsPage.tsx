import { useState } from 'react'
import { CalendarClock, CalendarPlus, MapPin, Video, XCircle } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, db, errorMessage, formatDate, isMissingMigration, one, safeUrl } from '../../dashboard/lib'
import { EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import type { InterviewRow, RecruiterParams } from '../types'
import { formatInterviewTime, formatInZone, INTERVIEW_STATUS_META, InterviewStatusBadge, setInterviewStatus } from '../workflow'

type Tab = 'upcoming' | 'past' | 'all'

export function InterviewsPage({ params }: { params: RecruiterParams }) {
  const r = useRecruiter()
  const pageSize = r.prefs.pageSize
  const [tab, setTab] = useState<Tab>('upcoming')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [jobId, setJobId] = useState(params.jobId ?? 'all')
  const [page, setPage] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const term = useDebounced(search)

  const jobs = useAsync(async () => {
    const { data, error } = await db().from('jobs').select('id, title').eq('recruiter_id', r.me.id).order('created_at', { ascending: false }).limit(300)
    if (error) throw error
    return data ?? []
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    const name = cleanSearch(term)
    const nowIso = new Date().toISOString()
    let q = db().from('interviews').select(
      `id, application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, cancel_reason, created_at,
       application:applications!inner(id, status, job_id, applicant:profiles${name ? '!inner' : ''}(id, full_name), job:jobs!inner(id, title, recruiter_id))`,
      { count: 'exact' },
    ).eq('application.job.recruiter_id', r.me.id)
    if (tab === 'upcoming') q = q.eq('status', 'scheduled').gte('scheduled_at', nowIso)
    if (tab === 'past') q = q.lt('scheduled_at', nowIso)
    if (status !== 'all') q = q.eq('status', status)
    if (jobId !== 'all') q = q.eq('application.job_id', jobId)
    if (name) q = q.ilike('application.applicant.full_name', `%${name}%`)
    const { data: rows, count, error: e } = await q.order('scheduled_at', { ascending: tab === 'upcoming' }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return {
      rows: (rows ?? []).map((i) => {
        const app = one(i.application as unknown as InterviewRow['application'] | InterviewRow['application'][])
        return { ...i, application: app ? { ...app, applicant: one(app.applicant as unknown as { id: string; full_name: string | null } | null), job: one(app.job as unknown as { id: string; title: string } | null) } : null }
      }) as InterviewRow[],
      total: count ?? 0,
    }
  }, [tab, term, status, jobId, page, pageSize, r.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const cancel = async (iv: InterviewRow) => {
    const who = iv.application?.applicant?.full_name || 'The applicant'
    const res = await r.confirm({ title: 'Cancel interview', message: `Cancel the interview on ${formatInterviewTime(iv.scheduled_at, iv.ends_at)}? ${who} will be notified in Job Lagbe.`, confirmLabel: 'Cancel interview', danger: true, inputLabel: 'Reason (optional, shared with the applicant)' })
    if (!res.confirmed) return
    setBusyId(iv.id)
    try {
      await r.ensureRecruiter()
      await setInterviewStatus(iv.id, 'cancelled', res.input)
      r.toast('Interview cancelled. The applicant has been notified.', 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not cancel: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  const complete = async (iv: InterviewRow, next: 'completed' | 'no_show') => {
    setBusyId(iv.id)
    try {
      await r.ensureRecruiter()
      await setInterviewStatus(iv.id, next)
      r.toast(next === 'completed' ? 'Marked as completed.' : 'Marked as no-show.', 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not update: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  return (
    <>
      <PageHeader
        title="Interviews"
        description="Times are shown in your timezone. Applicants are notified in Job Lagbe when you schedule, reschedule or cancel."
        actions={<button type="button" className="adm-btn adm-btn-primary" onClick={() => r.openInterviewForm(null)}><CalendarPlus size={14} /> Schedule interview</button>}
      />
      <div className="adm-tabs adm-tabs-page" role="tablist">
        {(['upcoming', 'past', 'all'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'is-active' : ''} onClick={() => { setTab(t); setStatus('all'); setPage(0) }}>
            {t === 'upcoming' ? 'Upcoming' : t === 'past' ? 'Past' : 'All'}
          </button>
        ))}
      </div>
      <Panel flush>
        <Toolbar>
          <SearchBox label="Search by applicant name" value={search} onChange={reset(setSearch)} placeholder="Applicant name…" />
          <FilterSelect label="Job" value={jobId} onChange={reset(setJobId)} options={[{ value: 'all', label: 'All my jobs' }, ...(jobs.data ?? []).map((j) => ({ value: j.id as string, label: j.title as string }))]} />
          {tab !== 'upcoming' && <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'Any status' }, ...Object.entries(INTERVIEW_STATUS_META).map(([value, m]) => ({ value, label: m.label }))]} />}
        </Toolbar>
        {error ? (
          <div className="adm-pad">
            <ErrorBox error={error} onRetry={reload} />
            {isMissingMigration(error) && <p className="adm-muted adm-small">Interview scheduling needs the recruiter database update (RECRUITER_SETUP.md).</p>}
          </div>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>When</th><th>Applicant</th><th className="adm-hide-sm">Job</th><th className="adm-hide-md">Where</th><th>Status</th><th className="adm-hide-lg">Created</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={7} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((iv) => {
                    const zone = formatInZone(iv.scheduled_at, iv.timezone)
                    const past = new Date(iv.scheduled_at).getTime() <= Date.now()
                    const app = iv.application
                    const url = safeUrl(iv.meeting_url)
                    return (
                      <tr key={iv.id}>
                        <td className="adm-nowrap"><strong>{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</strong>{zone && <span className="adm-cell-sub">as {zone}</span>}</td>
                        <td>{app ? <button type="button" className="adm-link" onClick={() => r.openApplication(app.id)}>{app.applicant?.full_name || 'Applicant'}</button> : '—'}<span className="adm-cell-sub adm-only-sm">{app?.job?.title}</span></td>
                        <td className="adm-hide-sm">{app?.job ? <button type="button" className="adm-link" onClick={() => r.openJob(app.job!.id)}>{app.job.title}</button> : '—'}</td>
                        <td className="adm-hide-md">
                          {iv.interview_mode === 'online'
                            ? (url ? <a className="adm-link" href={url} target="_blank" rel="noopener noreferrer"><Video size={13} /> Online</a> : 'Online')
                            : iv.location ? <span className="adm-ellipsis"><MapPin size={13} className="adm-inline-icon" />{iv.location}</span> : <span className="adm-muted">—</span>}
                        </td>
                        <td><InterviewStatusBadge status={iv.status} /></td>
                        <td className="adm-hide-lg adm-nowrap">{formatDate(iv.created_at)}</td>
                        <td>
                          {iv.status === 'scheduled' && (
                            <div className="adm-row-actions">
                              <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === iv.id} onClick={() => app && r.openInterviewForm({ applicationId: app.id, applicantName: app.applicant?.full_name || 'Applicant', jobTitle: app.job?.title ?? 'Job', interview: iv })}>Reschedule</button>
                              {past && <button type="button" className="adm-btn adm-btn-sm adm-hide-sm" disabled={busyId === iv.id} onClick={() => void complete(iv, 'completed')}>Completed</button>}
                              {past && <button type="button" className="adm-btn adm-btn-sm adm-hide-sm" disabled={busyId === iv.id} onClick={() => void complete(iv, 'no_show')}>No-show</button>}
                              <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Cancel interview" aria-label="Cancel interview" disabled={busyId === iv.id} onClick={() => void cancel(iv)}><XCircle size={15} /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && (
              <EmptyState icon={<CalendarClock size={20} />} title={tab === 'upcoming' ? 'No upcoming interviews' : 'No interviews found'}
                action={tab === 'upcoming' ? <button type="button" className="adm-btn adm-btn-sm" onClick={() => r.openInterviewForm(null)}><CalendarPlus size={13} /> Schedule interview</button> : undefined} />
            )}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
