import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, formatDate, one } from '../../dashboard/lib'
import { EmptyState, ErrorBox, FilterSelect, PageHeader, Pagination, Panel, Toolbar } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { closedReason, fetchCompanies, isJobOpen, JOB_COLUMNS } from '../api'
import { JobCard } from '../JobCard'
import type { PublicJob } from '../types'

type Row = { job_id: string; created_at: string; job: PublicJob | null }

export function SavedJobsPage() {
  const a = useApplicant()
  const pageSize = a.prefs.pageSize
  const [show, setShow] = useState('all')
  const [page, setPage] = useState(0)

  const { data, loading, error, reload } = useAsync(async () => {
    const { data: rows, count, error: e } = await db().from('saved_jobs')
      .select(`job_id, created_at, job:jobs(${JOB_COLUMNS})`, { count: 'exact' })
      .eq('employee_id', a.me.id)
      .order('created_at', { ascending: false })
      .range(page * pageSize, page * pageSize + pageSize - 1)
    if (e) throw e
    const list = (rows ?? []).map((r) => ({ ...r, job: one(r.job as unknown as PublicJob | PublicJob[] | null) })) as Row[]
    const companies = await fetchCompanies(list.map((r) => r.job?.recruiter_id).filter(Boolean) as string[])
    return { rows: list, total: count ?? 0, companies }
  }, [page, pageSize, a.refreshKey])

  const visible = (data?.rows ?? []).filter((r) => show === 'all' || (show === 'open' ? r.job && isJobOpen(r.job) : !r.job || !isJobOpen(r.job)))

  return (
    <>
      <PageHeader title="Saved jobs" description="Jobs you bookmarked. They are stored in your account, so they are here every time you sign in." />
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Show" value={show} onChange={setShow} options={[{ value: 'all', label: 'All saved jobs' }, { value: 'open', label: 'Still open' }, { value: 'closed', label: 'Closed / expired' }]} />
        </Toolbar>
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
          <div className={`adm-job-list ${loading ? 'is-loading' : ''}`}>
            {loading && !data && Array.from({ length: 3 }).map((_, i) => <div key={i} className="adm-job-card adm-job-skel"><span className="adm-skel" /><span className="adm-skel" /></div>)}
            {visible.map((r) => r.job ? (
              <JobCard key={r.job_id} job={r.job} company={data?.companies.get(r.job.recruiter_id)}
                extra={<span className="adm-muted adm-small">Saved {formatDate(r.created_at)}{closedReason(r.job) ? ` · ${closedReason(r.job)}` : ''}</span>} />
            ) : (
              <article key={r.job_id} className="adm-job-card">
                <div className="adm-job-main"><strong>Job no longer available</strong><span className="adm-muted adm-small">The recruiter closed or removed this job. Saved {formatDate(r.created_at)}.</span></div>
                <div className="adm-job-actions"><button type="button" className="adm-btn adm-btn-sm" disabled={a.savingId === r.job_id} onClick={() => void a.toggleSave(r.job_id)}>Remove</button></div>
              </article>
            ))}
            {data && visible.length === 0 && (
              <EmptyState icon={<Bookmark size={20} />} title={show === 'all' ? 'No saved jobs yet' : 'Nothing here'} message={show === 'all' ? 'Use the bookmark icon on any job to save it for later.' : undefined}
                action={show === 'all' ? <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => a.navigate('jobs')}>Browse jobs</button> : undefined} />
            )}
          </div>
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />}
      </Panel>
    </>
  )
}
