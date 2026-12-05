import { Archive, Briefcase, CalendarClock, CalendarPlus, ClipboardList, FilePen, Inbox, PlusCircle, RefreshCw, Rocket, SquareKanban, Star, Users } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, isMissingMigration, one, relativeTime } from '../../dashboard/lib'
import { Avatar, EmptyState, ErrorBox, JobStatusBadge, PageHeader, Panel, StatCard } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import type { RecruiterStats } from '../types'
import { appStatusLabel, ApplicationStatusBadge, formatInterviewTime } from '../workflow'

type RecentApp = { id: string; status: string; applied_at: string; job: { id: string; title: string } | null; applicant: { full_name: string | null; profile_photo_url: string | null } | null }
type UpcomingIv = { id: string; scheduled_at: string; ends_at: string | null; interview_mode: string | null; application: { id: string; applicant: { full_name: string | null } | null; job: { title: string } | null } | null }
type JobPerf = { id: string; title: string; status: string; created_at: string; applications: { status: string }[] }

async function loadOverview(me: string) {
  const client = db()
  const [stats, apps, ivs, jobs] = await Promise.all([
    client.rpc('recruiter_dashboard_stats'),
    client.from('applications')
      .select('id, status, applied_at, job:jobs!inner(id, title, recruiter_id), applicant:profiles(full_name, profile_photo_url)')
      .eq('job.recruiter_id', me).order('applied_at', { ascending: false }).limit(6),
    client.from('interviews')
      .select('id, scheduled_at, ends_at, interview_mode, application:applications!inner(id, applicant:profiles(full_name), job:jobs!inner(title, recruiter_id))')
      .eq('application.job.recruiter_id', me).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString())
      .order('scheduled_at').limit(6),
    client.from('jobs').select('id, title, status, created_at, applications(status)').eq('recruiter_id', me).order('created_at', { ascending: false }).limit(8),
  ])
  if (jobs.error) throw jobs.error
  if (apps.error) throw apps.error
  return {
    stats: stats.error ? null : (stats.data as RecruiterStats),
    statsError: stats.error,
    apps: (apps.data ?? []).map((a) => ({ ...a, job: one(a.job), applicant: one(a.applicant) })) as RecentApp[],
    ivs: ivs.error ? null : (ivs.data ?? []).map((i) => {
      const app = one(i.application as unknown as UpcomingIv['application'] | UpcomingIv['application'][])
      return { ...i, application: app ? { ...app, applicant: one(app.applicant as unknown as { full_name: string | null } | null), job: one(app.job as unknown as { title: string } | null) } : null }
    }) as UpcomingIv[],
    ivError: ivs.error,
    jobs: (jobs.data ?? []) as JobPerf[],
  }
}

export function OverviewPage() {
  const r = useRecruiter()
  const { data, loading, error, reload } = useAsync(() => loadOverview(r.me.id), [r.refreshKey])
  const s = data?.stats
  const sl = loading && !s

  return (
    <>
      <PageHeader
        title={`Welcome${r.me.full_name ? `, ${r.me.full_name.split(' ')[0]}` : ''}`}
        description={r.me.company_name ? `Recruiting for ${r.me.company_name.replace(/\.+$/, '')}. All numbers below are your own data.` : 'Add your company details in Company profile so candidates know who is hiring.'}
        actions={<>
          <button type="button" className="adm-btn" onClick={reload} disabled={loading}><RefreshCw size={14} className={loading ? 'adm-spin' : ''} /> Refresh</button>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => r.navigate('post-job')}><PlusCircle size={14} /> Post a job</button>
        </>}
      />
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {!!data?.statsError && (
        isMissingMigration(data.statsError)
          ? <div className="adm-callout adm-callout-red"><Inbox size={16} /><span>Statistics, shortlisting and interviews need the recruiter database update. Ask your administrator to run <code>20261203_002_recruiter_workflow.sql</code> (see RECRUITER_SETUP.md).</span></div>
          : <ErrorBox error={data.statsError} onRetry={reload} />
      )}

      <div className="adm-stats">
        <StatCard label="Jobs posted" value={s?.jobs} icon={<Briefcase size={17} />} loading={sl} onClick={() => r.navigate('jobs')} />
        <StatCard label="Active jobs" value={s?.jobs_active} icon={<Rocket size={17} />} loading={sl} />
        <StatCard label="Drafts" value={s?.jobs_draft} icon={<FilePen size={17} />} loading={sl} />
        <StatCard label="Closed jobs" value={s?.jobs_closed} icon={<Archive size={17} />} loading={sl} />
        <StatCard label="Applications" value={s?.applications} icon={<ClipboardList size={17} />} hint={s ? `${s.applications_7d} in last 7 days` : undefined} loading={sl} onClick={() => r.navigate('applicants')} />
        <StatCard label="Applied (not screened)" value={s?.submitted} icon={<Inbox size={17} />} loading={sl} onClick={() => r.navigate('pipeline')} />
        <StatCard label="Shortlisted" value={s?.shortlisted} icon={<Star size={17} />} loading={sl} onClick={() => r.navigate('shortlisted')} />
        <StatCard label="Interviews scheduled" value={s?.interviews_scheduled} icon={<CalendarClock size={17} />} hint={s ? `${s.interviews_upcoming} upcoming · ${s.interviews_next_7d} this week` : undefined} loading={sl} onClick={() => r.navigate('interviews')} />
      </div>

      <div className="adm-grid-2">
        <Panel title="Latest applicants" actions={<button type="button" className="adm-link" onClick={() => r.navigate('applicants')}>All applicants</button>} flush>
          {data && data.apps.length === 0 ? <EmptyState icon={<Users size={20} />} title="No applications yet" message="Applications to your active jobs will appear here." /> : (
            <ul className="adm-list">
              {(data?.apps ?? []).map((a) => (
                <li key={a.id}>
                  <button type="button" className="adm-list-btn" onClick={() => r.openApplication(a.id)}>
                    <Avatar name={a.applicant?.full_name} url={a.applicant?.profile_photo_url} size={28} />
                    <span className="adm-list-main"><strong>{a.applicant?.full_name || 'Applicant'}</strong><span>{a.job?.title} · {relativeTime(a.applied_at)}</span></span>
                    <ApplicationStatusBadge status={a.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Upcoming interviews" actions={<button type="button" className="adm-link" onClick={() => r.navigate('interviews')}>All interviews</button>} flush>
          {data && data.ivs === null ? <div className="adm-pad"><p className="adm-muted adm-small">Interviews are unavailable until the recruiter database update is applied.</p></div>
            : data && data.ivs?.length === 0 ? (
              <EmptyState icon={<CalendarClock size={20} />} title="No upcoming interviews" action={<button type="button" className="adm-btn adm-btn-sm" onClick={() => r.openInterviewForm(null)}><CalendarPlus size={13} /> Schedule one</button>} />
            ) : (
              <ul className="adm-list">
                {(data?.ivs ?? []).map((i) => (
                  <li key={i.id}>
                    <button type="button" className="adm-list-btn" onClick={() => i.application && r.openApplication(i.application.id)}>
                      <span className="adm-list-main"><strong>{i.application?.applicant?.full_name || 'Applicant'}</strong><span>{formatInterviewTime(i.scheduled_at, i.ends_at)} · {i.application?.job?.title}</span></span>
                      <span className="adm-badge adm-badge-blue">{i.interview_mode === 'in_person' ? 'In person' : 'Online'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>

      <Panel title="Job performance" actions={<button type="button" className="adm-link" onClick={() => r.navigate('jobs')}>Manage jobs</button>} flush>
        {data && data.jobs.length === 0 ? (
          <EmptyState icon={<Briefcase size={20} />} title="You haven't posted a job yet" action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => r.navigate('post-job')}><PlusCircle size={13} /> Post your first job</button>} />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Job</th><th>Status</th><th className="adm-num">Applicants</th><th className="adm-num adm-hide-sm">{appStatusLabel('submitted')}</th><th className="adm-num adm-hide-sm">Shortlisted</th><th className="adm-num adm-hide-md">Interview</th><th className="adm-num adm-hide-md">Offer</th><th className="adm-num adm-hide-md">Hired</th></tr></thead>
              <tbody>
                {(data?.jobs ?? []).map((j) => {
                  const c = (st: string) => j.applications.filter((a) => a.status === st).length
                  return (
                    <tr key={j.id} className="adm-row-link" tabIndex={0} onClick={() => r.openJob(j.id)} onKeyDown={(e) => { if (e.key === 'Enter') r.openJob(j.id) }}>
                      <td><strong>{j.title}</strong><span className="adm-cell-sub">Posted {relativeTime(j.created_at)}</span></td>
                      <td><JobStatusBadge status={j.status} /></td>
                      <td className="adm-num">{j.applications.length}</td>
                      <td className="adm-num adm-hide-sm">{c('submitted')}</td>
                      <td className="adm-num adm-hide-sm">{c('shortlisted')}</td>
                      <td className="adm-num adm-hide-md">{c('interview')}</td>
                      <td className="adm-num adm-hide-md">{c('offered')}</td>
                      <td className="adm-num adm-hide-md">{c('hired')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Quick actions">
        <div className="adm-quick">
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => r.navigate('post-job')}><PlusCircle size={14} /> Post a job</button>
          <button type="button" className="adm-btn" onClick={() => r.navigate('applicants')}><Users size={14} /> Review applicants</button>
          <button type="button" className="adm-btn" onClick={() => r.navigate('pipeline')}><SquareKanban size={14} /> Open pipeline</button>
          <button type="button" className="adm-btn" onClick={() => r.navigate('shortlisted')}><Star size={14} /> Shortlisted candidates</button>
          <button type="button" className="adm-btn" onClick={() => r.openInterviewForm(null)}><CalendarPlus size={14} /> Schedule interview</button>
        </div>
      </Panel>
    </>
  )
}
