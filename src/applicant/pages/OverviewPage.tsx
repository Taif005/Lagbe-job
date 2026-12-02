import { useState, type FormEvent } from 'react'
import { Bell, Bookmark, CalendarClock, CheckCircle2, Circle, ClipboardList, FileText, Inbox, Search, Sparkles, Star, Trophy } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, one, relativeTime } from '../../dashboard/lib'
import { EmptyState, ErrorBox, PageHeader, Panel, StatCard } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { ApplicantStatusBadge, fetchCompanies, JOB_COLUMNS, profileChecklist, recommendJobs } from '../api'
import { JobCard } from '../JobCard'
import { InterviewCard } from '../InterviewCard'
import type { ApplicantStats, MyInterview, PublicJob } from '../types'

type RecentApp = { id: string; status: string; applied_at: string; job: { title: string; company: string } | null }

async function loadOverview(me: string) {
  const client = db()
  const today = new Date().toISOString().slice(0, 10)
  const [stats, apps, ivs, notes, resumes, jobs] = await Promise.all([
    client.rpc('applicant_dashboard_stats'),
    client.from('applications').select('id, status, applied_at, job:jobs(title, company)').eq('employee_id', me).order('applied_at', { ascending: false }).limit(5),
    client.from('interviews').select('id, application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, cancel_reason, application:applications!inner(employee_id, job:jobs(id, title, company))')
      .eq('application.employee_id', me).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(3),
    client.from('notifications').select('id, message, created_at, read_at').eq('user_id', me).order('created_at', { ascending: false }).limit(5),
    client.from('resumes').select('id', { count: 'exact', head: true }).eq('employee_id', me),
    client.from('jobs').select(JOB_COLUMNS).eq('status', 'active').or(`deadline.is.null,deadline.gte.${today}`).order('created_at', { ascending: false }).limit(150),
  ])
  if (apps.error) throw apps.error
  const jobList = (jobs.data ?? []) as PublicJob[]
  return {
    stats: stats.error ? null : stats.data as ApplicantStats,
    apps: (apps.data ?? []).map((r) => ({ ...r, job: one(r.job) })) as RecentApp[],
    ivs: ivs.error ? [] : (ivs.data ?? []).map((i) => {
      const app = one(i.application as unknown as { job: unknown } | null)
      return { ...i, job: one(app?.job as MyInterview['job'] | null) }
    }) as MyInterview[],
    notes: (notes.data ?? []) as { id: string; message: string | null; created_at: string; read_at: string | null }[],
    resumeCount: resumes.count ?? 0,
    jobs: jobList,
  }
}

export function OverviewPage() {
  const a = useApplicant()
  const { data, loading, error, reload } = useAsync(() => loadOverview(a.me.id), [a.refreshKey])
  const [q, setQ] = useState('')
  const s = data?.stats
  const checklist = profileChecklist(a.me, data?.resumeCount ?? 0)
  const done = checklist.filter((c) => c.done).length
  const pct = Math.round((done / checklist.length) * 100)
  const recs = data ? recommendJobs(a.me, data.jobs, new Set(a.applied.keys())) : []
  const recCompanies = useAsync(() => fetchCompanies(recs.map((r) => r.job.recruiter_id)), [recs.map((r) => r.job.id).join(',')])
  const awaiting = s ? s.submitted + s.reviewed : undefined

  const search = (e: FormEvent) => { e.preventDefault(); a.navigate('jobs', { search: q.trim() }) }

  return (
    <>
      <PageHeader title={`Welcome${a.me.full_name ? `, ${a.me.full_name.split(' ')[0]}` : ''}!`} description="Here is where your job search stands today." />
      <form className="adm-hero-search" onSubmit={search} role="search">
        <Search size={16} aria-hidden="true" />
        <label htmlFor="ov-search" className="adm-sr-only">Search jobs</label>
        <input id="ov-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search jobs by title, company or keyword" maxLength={80} />
        <button type="submit" className="adm-btn adm-btn-primary">Search jobs</button>
      </form>
      {!!error && <ErrorBox error={error} onRetry={reload} />}

      <div className="adm-stats">
        <StatCard label="Applications" value={s?.applications} icon={<ClipboardList size={17} />} loading={loading && !s} onClick={() => a.navigate('applications')} />
        <StatCard label="Awaiting review" value={awaiting} icon={<Inbox size={17} />} hint="Submitted or under review" loading={loading && !s} />
        <StatCard label="Shortlisted" value={s?.shortlisted} icon={<Star size={17} />} loading={loading && !s} />
        <StatCard label="Upcoming interviews" value={s?.interviews_upcoming} icon={<CalendarClock size={17} />} loading={loading && !s} onClick={() => a.navigate('interviews')} />
        <StatCard label="Hired" value={s?.hired} icon={<Trophy size={17} />} loading={loading && !s} />
        <StatCard label="Saved jobs" value={s?.saved ?? a.savedIds.size} icon={<Bookmark size={17} />} loading={loading && !s} onClick={() => a.navigate('saved')} />
        <StatCard label="Resumes" value={s?.resumes ?? data?.resumeCount} icon={<FileText size={17} />} loading={loading && !data} onClick={() => a.navigate('resumes')} />
      </div>
      {data && !s && <p className="adm-muted adm-small">Some totals need the applicant database update (APPLICANT_SETUP.md).</p>}

      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Recent applications" actions={<button type="button" className="adm-link" onClick={() => a.navigate('applications')}>All applications</button>} flush>
          {data && data.apps.length === 0 ? (
            <EmptyState icon={<ClipboardList size={20} />} title="You haven't applied yet" action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => a.navigate('jobs')}>Browse jobs</button>} />
          ) : (
            <ul className="adm-list">
              {(data?.apps ?? []).map((r) => (
                <li key={r.id}>
                  <button type="button" className="adm-list-btn" onClick={() => a.openApplication(r.id)}>
                    <span className="adm-list-main"><strong>{r.job?.title ?? 'Job no longer available'}</strong><span>{r.job?.company} · applied {relativeTime(r.applied_at)}</span></span>
                    <ApplicantStatusBadge status={r.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={`Profile ${pct}% complete`} actions={<button type="button" className="adm-link" onClick={() => a.navigate('profile')}>Edit profile</button>}>
          <div className="adm-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><span style={{ width: `${pct}%` }} /></div>
          <ul className="adm-checklist">
            {checklist.map((c) => (
              <li key={c.key} className={c.done ? 'is-done' : ''}>
                {c.done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                {c.done ? <span>{c.label}</span> : <button type="button" className="adm-link" onClick={() => a.navigate(c.section)}>{c.label}</button>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="adm-grid-2">
        <Panel title="Upcoming interviews" actions={<button type="button" className="adm-link" onClick={() => a.navigate('interviews')}>All interviews</button>}>
          {data && data.ivs.length === 0 ? <p className="adm-muted adm-small">No upcoming interviews. When a recruiter schedules one, it appears here.</p> : (
            <div className="adm-iv-cards">{(data?.ivs ?? []).map((iv) => <InterviewCard key={iv.id} iv={iv} showJob />)}</div>
          )}
        </Panel>
        <Panel title="Recent notifications" actions={<button type="button" className="adm-link" onClick={() => a.navigate('notifications')}>All notifications</button>} flush>
          {data && data.notes.length === 0 ? <EmptyState icon={<Bell size={20} />} title="No notifications yet" /> : (
            <ul className="adm-notif-list">
              {(data?.notes ?? []).map((n) => (
                <li key={n.id} className={n.read_at ? '' : 'is-unread'}><span className="adm-notif-dot" aria-hidden="true" /><div><p>{n.message}</p><span className="adm-muted adm-small">{relativeTime(n.created_at)}</span></div></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={<><Sparkles size={15} /> Recommended for you</>} actions={<button type="button" className="adm-link" onClick={() => a.navigate('jobs')}>Browse all jobs</button>} flush>
        {data && recs.length === 0 ? (
          <div className="adm-pad"><p className="adm-muted adm-small">{a.me.skills || a.me.headline ? 'No open jobs match your skills or headline right now.' : 'Add your skills and a headline to your profile to get job suggestions.'}</p></div>
        ) : (
          <div className="adm-job-list">
            {recs.map((r) => <JobCard key={r.job.id} job={r.job} company={recCompanies.data?.get(r.job.recruiter_id)} extra={<span className="adm-match">Matches your profile: {r.matched.join(', ')}</span>} />)}
          </div>
        )}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">Recommendations use simple keyword matching between your skills/headline and job titles and descriptions — no AI is involved. Jobs you already applied to are left out.</p>
    </>
  )
}
