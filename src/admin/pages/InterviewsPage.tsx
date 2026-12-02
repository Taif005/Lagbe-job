import { useState } from 'react'
import { CalendarClock, MapPin, Video, XCircle } from 'lucide-react'
import { useAdmin, useAsync, useDebounced } from '../hooks'
import { cleanSearch, db, errorMessage, formatDate, isMissingMigration, one, safeUrl } from '../lib'
import { EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { formatInterviewTime, formatInZone, INTERVIEW_STATUS_META, InterviewStatusBadge } from '../../dashboard/status'
import { InterviewReschedule, type InterviewRecord } from '../InterviewReschedule'

type Person = { id: string; full_name: string | null }
type Row = InterviewRecord & {
  application: { id: string; applicant: Person | null; job: { id: string; title: string; recruiter: (Person & { company_name: string | null }) | null } | null } | null
}
type Tab = 'upcoming' | 'past' | 'all'

export function InterviewsPage() {
  const admin = useAdmin()
  const pageSize = admin.prefs.pageSize
  const [tab, setTab] = useState<Tab>('upcoming')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [mode, setMode] = useState('all')
  const [page, setPage] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Row | null>(null)
  const term = useDebounced(search)

  const { data, loading, error, reload } = useAsync(async () => {
    const name = cleanSearch(term)
    const now = new Date().toISOString()
    let q = db().from('interviews').select(
      `id, application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, cancel_reason, created_at,
       application:applications!inner(id, applicant:profiles${name ? '!inner' : ''}(id, full_name), job:jobs(id, title, recruiter:profiles!jobs_recruiter_id_fkey(id, full_name, company_name)))`,
      { count: 'exact' },
    )
    if (tab === 'upcoming') q = q.eq('status', 'scheduled').gte('scheduled_at', now)
    if (tab === 'past') q = q.lt('scheduled_at', now)
    if (status !== 'all') q = q.eq('status', status)
    if (mode !== 'all') q = q.eq('interview_mode', mode)
    if (name) q = q.ilike('application.applicant.full_name', `%${name}%`)
    const { data: rows, count, error: e } = await q.order('scheduled_at', { ascending: tab === 'upcoming' }).order('id').range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    return {
      rows: (rows ?? []).map((r) => {
        const app = one(r.application as unknown as Row['application'] | Row['application'][])
        const job = app ? one(app.job as unknown as NonNullable<Row['application']>['job'] | NonNullable<Row['application']>['job'][]) : null
        return {
          ...r,
          application: app ? {
            ...app,
            applicant: one(app.applicant as unknown as Person | Person[] | null),
            job: job ? { ...job, recruiter: one(job.recruiter as unknown as (Person & { company_name: string | null }) | null) } : null,
          } : null,
        }
      }) as Row[],
      total: count ?? 0,
    }
  }, [tab, term, status, mode, page, pageSize, admin.refreshKey])

  const reset = <T,>(setter: (v: T) => void) => (v: T) => { setter(v); setPage(0) }

  const setIvStatus = async (iv: Row, next: 'cancelled' | 'completed' | 'no_show') => {
    const who = iv.application?.applicant?.full_name || 'The applicant'
    const res = await admin.confirm(next === 'cancelled' ? {
      title: 'Cancel interview',
      message: `Cancel the interview on ${formatInterviewTime(iv.scheduled_at, iv.ends_at)}? ${who} will be notified in Job Lagbe. The recruiter will see the cancellation in their dashboard.`,
      confirmLabel: 'Cancel interview', danger: true, inputLabel: 'Reason (shared with the applicant, recorded in the audit log)', inputRequired: true,
    } : {
      title: next === 'completed' ? 'Mark completed' : 'Mark no-show',
      message: 'This updates the interview record for the recruiter and is recorded in the audit log.',
      confirmLabel: next === 'completed' ? 'Mark completed' : 'Mark no-show',
    })
    if (!res.confirmed) return
    setBusyId(iv.id)
    try {
      await admin.ensureAdmin()
      const { error: e } = await db().rpc('admin_set_interview_status', { p_interview_id: iv.id, p_status: next, p_reason: res.input || null })
      if (e) throw e
      admin.toast(next === 'cancelled' ? 'Interview cancelled. The applicant has been notified.' : 'Interview updated.', 'success')
      admin.notifyChanged()
    } catch (e) {
      admin.toast(`Could not update interview: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  return (
    <>
      <PageHeader title="Interview management" description="All interviews across the platform, shown in your timezone. Recruiters schedule interviews; admins can reschedule, cancel or update them." />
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
          {tab !== 'upcoming' && <FilterSelect label="Status" value={status} onChange={reset(setStatus)} options={[{ value: 'all', label: 'Any status' }, ...Object.entries(INTERVIEW_STATUS_META).map(([value, m]) => ({ value, label: m.label }))]} />}
          <FilterSelect label="Type" value={mode} onChange={reset(setMode)} options={[{ value: 'all', label: 'Any type' }, { value: 'online', label: 'Online' }, { value: 'in_person', label: 'In person' }]} />
        </Toolbar>
        {error ? (
          <div className="adm-pad"><ErrorBox error={error} onRetry={reload} />{isMissingMigration(error) && <p className="adm-muted adm-small">Interview management needs migrations 002 and 003.</p>}</div>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>When</th><th>Applicant</th><th className="adm-hide-sm">Job</th><th className="adm-hide-md">Recruiter</th><th className="adm-hide-lg">Where</th><th>Status</th><th className="adm-hide-lg">Created</th><th><span className="adm-sr-only">Actions</span></th></tr></thead>
              {loading && !data ? <SkeletonRows cols={8} /> : (
                <tbody className={loading ? 'is-loading' : ''}>
                  {(data?.rows ?? []).map((iv) => {
                    const app = iv.application
                    const zone = formatInZone(iv.scheduled_at, iv.timezone)
                    const past = new Date(iv.scheduled_at).getTime() <= Date.now()
                    const url = safeUrl(iv.meeting_url)
                    return (
                      <tr key={iv.id}>
                        <td className="adm-nowrap"><button type="button" className="adm-link" onClick={() => app && admin.openApplication(app.id)}><strong>{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</strong></button>{zone && <span className="adm-cell-sub">as {zone}</span>}</td>
                        <td>{app?.applicant ? <button type="button" className="adm-link" onClick={() => admin.openUser(app.applicant!.id)}>{app.applicant.full_name || 'Applicant'}</button> : <span className="adm-muted">—</span>}</td>
                        <td className="adm-hide-sm">{app?.job ? <button type="button" className="adm-link" onClick={() => admin.openJob(app.job!.id)}>{app.job.title}</button> : '—'}</td>
                        <td className="adm-hide-md">{app?.job?.recruiter ? <button type="button" className="adm-link" onClick={() => admin.openUser(app.job!.recruiter!.id)}>{app.job.recruiter.full_name || 'Recruiter'}</button> : '—'}<span className="adm-cell-sub">{app?.job?.recruiter?.company_name}</span></td>
                        <td className="adm-hide-lg">{iv.interview_mode === 'online' ? (url ? <a className="adm-link" href={url} target="_blank" rel="noopener noreferrer"><Video size={13} /> Online</a> : 'Online') : iv.location ? <span className="adm-ellipsis"><MapPin size={13} className="adm-inline-icon" />{iv.location}</span> : <span className="adm-muted">—</span>}</td>
                        <td><InterviewStatusBadge status={iv.status} />{iv.cancel_reason && <span className="adm-cell-sub" title={iv.cancel_reason}>{iv.cancel_reason}</span>}</td>
                        <td className="adm-hide-lg adm-nowrap">{formatDate(iv.created_at)}</td>
                        <td>
                          {iv.status === 'scheduled' && (
                            <div className="adm-row-actions">
                              <button type="button" className="adm-btn adm-btn-sm" disabled={busyId === iv.id} onClick={() => setEditing(iv)}>Reschedule</button>
                              {past && <button type="button" className="adm-btn adm-btn-sm adm-hide-sm" disabled={busyId === iv.id} onClick={() => void setIvStatus(iv, 'completed')}>Completed</button>}
                              {past && <button type="button" className="adm-btn adm-btn-sm adm-hide-sm" disabled={busyId === iv.id} onClick={() => void setIvStatus(iv, 'no_show')}>No-show</button>}
                              <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Cancel interview" aria-label="Cancel interview" disabled={busyId === iv.id} onClick={() => void setIvStatus(iv, 'cancelled')}><XCircle size={15} /></button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              )}
            </table>
            {data && data.rows.length === 0 && <EmptyState icon={<CalendarClock size={20} />} title={tab === 'upcoming' ? 'No upcoming interviews' : 'No interviews found'} />}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
      {editing && (
        <InterviewReschedule
          interview={editing}
          label={`${editing.application?.applicant?.full_name || 'Applicant'} · ${editing.application?.job?.title ?? 'Job'}`}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
