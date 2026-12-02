import { Briefcase, Building2, ClipboardList, FileText, Mail, RefreshCw, ShieldCheck, UserPlus, Users, UserSearch, FilePen, Archive, Rocket, BarChart3, CalendarClock } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { daysAgo, db, isoDay, isMissingMigration, one, relativeTime } from '../lib'
import type { DashboardStats, SeriesPoint } from '../types'
import { Avatar, BarChart, EmptyState, ErrorBox, JobStatusBadge, MessageStatusBadge, PageHeader, Panel, RoleBadge, StatCard } from '../../dashboard/ui'
import { ApplicationStatusBadge } from '../../dashboard/status'
import { formatInterviewTime } from '../../dashboard/status'

type Recent = {
  users: { id: string; full_name: string | null; role: string; created_at: string; profile_photo_url: string | null }[]
  jobs: { id: string; title: string; company: string; status: string; created_at: string }[]
  applications: { id: string; status: string | null; applied_at: string; job: { id: string; title: string } | null; applicant: { id: string; full_name: string | null } | null }[]
  messages: { id: string; name: string | null; subject: string | null; status?: string | null; created_at: string }[]
  interviews: { id: string; scheduled_at: string; ends_at: string | null; application: { id: string; applicant: { full_name: string | null } | null; job: { title: string } | null } | null }[] | null
}

async function loadOverview(): Promise<{ stats: DashboardStats; series: SeriesPoint[]; recent: Recent }> {
  const client = db()
  const [stats, series, users, jobs, apps, messages, interviews] = await Promise.all([
    client.rpc('admin_dashboard_stats'),
    client.rpc('admin_activity_series', { p_from: daysAgo(29), p_to: isoDay(new Date()) }),
    client.from('profiles').select('id, full_name, role, created_at, profile_photo_url').order('created_at', { ascending: false }).limit(6),
    client.from('jobs').select('id, title, company, status, created_at').order('created_at', { ascending: false }).limit(6),
    client.from('applications').select('id, status, applied_at, job:jobs(id, title), applicant:profiles(id, full_name)').order('applied_at', { ascending: false }).limit(6),
    client.from('contact_messages').select('id, name, subject, status, created_at').order('created_at', { ascending: false }).limit(6),
    client.from('interviews').select('id, scheduled_at, ends_at, application:applications(id, applicant:profiles(full_name), job:jobs(title))').eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString()).order('scheduled_at').limit(6),
  ])
  for (const r of [stats, series, users, jobs, apps, messages]) if (r.error) throw r.error
  return {
    stats: stats.data as DashboardStats,
    series: ((series.data ?? []) as SeriesPoint[]).map((p) => ({ ...p, users: Number(p.users), jobs: Number(p.jobs), applications: Number(p.applications) })),
    recent: {
      users: (users.data ?? []) as Recent['users'],
      jobs: (jobs.data ?? []) as Recent['jobs'],
      applications: (apps.data ?? []).map((a) => ({ ...a, job: one(a.job), applicant: one(a.applicant) })) as Recent['applications'],
      messages: (messages.data ?? []) as Recent['messages'],
      interviews: interviews.error ? null : (interviews.data ?? []).map((i) => {
        const app = one(i.application as unknown as { id: string; applicant: unknown; job: unknown } | null)
        return { ...i, application: app ? { id: app.id, applicant: one(app.applicant as { full_name: string | null } | null), job: one(app.job as { title: string } | null) } : null }
      }) as Recent['interviews'],
    },
  }
}

const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function OverviewPage() {
  const admin = useAdmin()
  const { data, loading, error, reload } = useAsync(loadOverview, [admin.refreshKey])
  const s = data?.stats

  if (error && isMissingMigration(error)) {
    return (
      <>
        <PageHeader title="Overview" />
        <ErrorBox error={error} onRetry={reload} />
        <Panel title="Finish setting up the admin dashboard">
          <ol className="adm-steps">
            <li>Open your Supabase project → <strong>SQL Editor</strong>.</li>
            <li>Paste the contents of <code>supabase/migrations/20261202_001_admin_dashboard.sql</code> and click <strong>Run</strong>.</li>
            <li>Come back here and click Retry.</li>
          </ol>
          <p className="adm-muted adm-small">Full instructions are in <code>ADMIN_SETUP.md</code> in the project folder.</p>
        </Panel>
      </>
    )
  }

  const chart = (key: 'users' | 'jobs' | 'applications') => (data?.series ?? []).map((p) => ({ key: p.day, label: shortDay(p.day), value: p[key] }))

  return (
    <>
      <PageHeader
        title={`Welcome back${admin.me.full_name ? `, ${admin.me.full_name.split(' ')[0]}` : ''}`}
        description="Live platform totals from your Supabase database."
        actions={<button type="button" className="adm-btn" onClick={reload} disabled={loading}><RefreshCw size={14} className={loading ? 'adm-spin' : ''} /> Refresh</button>}
      />
      {!!error && <ErrorBox error={error} onRetry={reload} />}

      <div className="adm-stats">
        <StatCard label="Total users" value={s?.users} icon={<Users size={17} />} hint={s ? `+${s.users_7d} in 7 days` : undefined} loading={loading && !s} onClick={() => admin.navigate('users')} />
        <StatCard label="Applicants" value={s?.applicants} icon={<UserSearch size={17} />} loading={loading && !s} onClick={() => admin.navigate('applicants')} />
        <StatCard label="Recruiters" value={s?.recruiters} icon={<Building2 size={17} />} loading={loading && !s} onClick={() => admin.navigate('recruiters')} />
        <StatCard label="Administrators" value={s?.admins} icon={<ShieldCheck size={17} />} hint={s?.suspended ? `${s.suspended} suspended account(s)` : undefined} loading={loading && !s} />
        <StatCard label="Total jobs" value={s?.jobs} icon={<Briefcase size={17} />} loading={loading && !s} onClick={() => admin.navigate('jobs')} />
        <StatCard label="Active jobs" value={s?.jobs_active} icon={<Rocket size={17} />} loading={loading && !s} />
        <StatCard label="Draft jobs" value={s?.jobs_draft} icon={<FilePen size={17} />} loading={loading && !s} />
        <StatCard label="Closed jobs" value={s?.jobs_closed} icon={<Archive size={17} />} loading={loading && !s} />
        <StatCard label="Applications" value={s?.applications} icon={<ClipboardList size={17} />} hint={s ? `${s.applications_7d} in last 7 days` : undefined} loading={loading && !s} onClick={() => admin.navigate('applications')} />
        <StatCard label="Resumes" value={s?.resumes} icon={<FileText size={17} />} loading={loading && !s} onClick={() => admin.navigate('resumes')} />
        <StatCard label="Upcoming interviews" value={s?.interviews_upcoming} icon={<CalendarClock size={17} />} hint={s?.interviews_next_7d !== undefined ? `${s.interviews_next_7d} in the next 7 days` : undefined} loading={loading && !s} onClick={() => admin.navigate('interviews')} />
        <StatCard label="New messages" value={s?.messages_new} icon={<Mail size={17} />} hint={s ? `${s.messages} total` : undefined} loading={loading && !s} onClick={() => admin.navigate('messages')} />
      </div>

      <div className="adm-grid-3">
        <Panel title="User growth · 30 days"><BarChart title="New registrations per day (UTC)" data={chart('users')} /></Panel>
        <Panel title="Job postings · 30 days"><BarChart title="Jobs created per day (UTC)" data={chart('jobs')} /></Panel>
        <Panel title="Applications · 30 days"><BarChart title="Applications per day (UTC)" data={chart('applications')} /></Panel>
      </div>

      <div className="adm-grid-2">
        <Panel title="Recent registrations" actions={<button type="button" className="adm-link" onClick={() => admin.navigate('users')}>All users</button>} flush>
          {data && data.recent.users.length === 0 ? <EmptyState icon={<UserPlus size={20} />} title="No users yet" /> : (
            <ul className="adm-list">
              {(data?.recent.users ?? []).map((u) => (
                <li key={u.id}>
                  <button type="button" className="adm-list-btn" onClick={() => admin.openUser(u.id)}>
                    <Avatar name={u.full_name} url={u.profile_photo_url} size={28} />
                    <span className="adm-list-main"><strong>{u.full_name || 'Unnamed user'}</strong><span>{relativeTime(u.created_at)}</span></span>
                    <RoleBadge role={u.role} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recently created jobs" actions={<button type="button" className="adm-link" onClick={() => admin.navigate('jobs')}>All jobs</button>} flush>
          {data && data.recent.jobs.length === 0 ? <EmptyState icon={<Briefcase size={20} />} title="No jobs yet" /> : (
            <ul className="adm-list">
              {(data?.recent.jobs ?? []).map((j) => (
                <li key={j.id}>
                  <button type="button" className="adm-list-btn" onClick={() => admin.openJob(j.id)}>
                    <span className="adm-list-main"><strong>{j.title}</strong><span>{j.company} · {relativeTime(j.created_at)}</span></span>
                    <JobStatusBadge status={j.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent applications" actions={<button type="button" className="adm-link" onClick={() => admin.navigate('applications')}>All applications</button>} flush>
          {data && data.recent.applications.length === 0 ? <EmptyState icon={<ClipboardList size={20} />} title="No applications yet" /> : (
            <ul className="adm-list">
              {(data?.recent.applications ?? []).map((a) => (
                <li key={a.id}>
                  <button type="button" className="adm-list-btn" onClick={() => admin.openApplication(a.id)}>
                    <span className="adm-list-main"><strong>{a.applicant?.full_name || 'Applicant'}</strong><span>{a.job?.title || 'Job unavailable'} · {relativeTime(a.applied_at)}</span></span>
                    <ApplicationStatusBadge status={a.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Upcoming interviews" actions={<button type="button" className="adm-link" onClick={() => admin.navigate('interviews')}>All interviews</button>} flush>
          {data && data.recent.interviews === null ? <div className="adm-pad"><p className="adm-muted adm-small">Interview data is unavailable.</p></div>
            : data && data.recent.interviews?.length === 0 ? <EmptyState icon={<CalendarClock size={20} />} title="No upcoming interviews" /> : (
            <ul className="adm-list">
              {(data?.recent.interviews ?? []).map((i) => (
                <li key={i.id}>
                  <button type="button" className="adm-list-btn" onClick={() => i.application && admin.openApplication(i.application.id)}>
                    <span className="adm-list-main"><strong>{i.application?.applicant?.full_name || 'Applicant'}</strong><span>{formatInterviewTime(i.scheduled_at, i.ends_at)} · {i.application?.job?.title}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent contact messages" actions={<button type="button" className="adm-link" onClick={() => admin.navigate('messages')}>Inbox</button>} flush>
          {data && data.recent.messages.length === 0 ? <EmptyState icon={<Mail size={20} />} title="No messages yet" /> : (
            <ul className="adm-list">
              {(data?.recent.messages ?? []).map((m) => (
                <li key={m.id}>
                  <button type="button" className="adm-list-btn" onClick={() => admin.navigate('messages')}>
                    <span className="adm-list-main"><strong>{m.subject || '(no subject)'}</strong><span>{m.name || 'Unknown sender'} · {relativeTime(m.created_at)}</span></span>
                    <MessageStatusBadge status={m.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Quick links">
        <div className="adm-quick">
          <button type="button" className="adm-btn" onClick={() => admin.navigate('jobs')}><Briefcase size={14} /> Moderate jobs</button>
          <button type="button" className="adm-btn" onClick={() => admin.navigate('users')}><Users size={14} /> Manage users</button>
          <button type="button" className="adm-btn" onClick={() => admin.navigate('messages')}><Mail size={14} /> Contact inbox</button>
          <button type="button" className="adm-btn" onClick={() => admin.navigate('reports')}><BarChart3 size={14} /> Reports</button>
          <button type="button" className="adm-btn" onClick={() => admin.navigate('settings')}><ShieldCheck size={14} /> Audit log & system checks</button>
        </div>
      </Panel>
    </>
  )
}
