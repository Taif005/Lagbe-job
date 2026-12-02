import { useState } from 'react'
import { Info } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { daysAgo, db, isoDay, roleLabel } from '../lib'
import { appStatusLabel, INTERVIEW_STATUS_META } from '../../dashboard/status'
import type { SeriesPoint } from '../types'
import { BarChart, BreakdownList, DateInput, EmptyState, ErrorBox, FilterSelect, JobStatusBadge, PageHeader, Panel, StatCard, Toolbar } from '../../dashboard/ui'
import { Briefcase, CalendarClock, ClipboardList, UserPlus, Users } from 'lucide-react'

type Summary = {
  users_by_role: Record<string, number>
  jobs_by_status: Record<string, number>
  applications_by_status: Record<string, number>
  active_applicants: number
  jobs_receiving_applications: number
}
type TopJob = { job_id: string; title: string; company: string; status: string; applications: number }
type TopRecruiter = { recruiter_id: string; full_name: string | null; company_name: string | null; jobs: number; active_jobs: number; applications: number }

const PRESETS: Record<string, number> = { '7': 6, '30': 29, '90': 89, '365': 364 }

type Gran = 'auto' | 'day' | 'week' | 'month'
type DayRow = { day: string } & Record<string, unknown>

/**
 * Group daily rows by day, ISO week (Monday start) or calendar month (all UTC).
 * 'auto' = days up to 45 days, weeks up to ~6 months, months beyond.
 */
function bucket(points: DayRow[], key: string, gran: Gran) {
  const g: Exclude<Gran, 'auto'> = gran !== 'auto' ? gran : points.length <= 45 ? 'day' : points.length <= 190 ? 'week' : 'month'
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' })
  const groups = new Map<string, { label: string; value: number }>()
  for (const p of points) {
    let k = p.day
    let label = fmt(p.day, { month: 'short', day: 'numeric' })
    if (g === 'week') {
      const d = new Date(`${p.day}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
      k = d.toISOString().slice(0, 10)
      label = `Week of ${fmt(k, { month: 'short', day: 'numeric' })}`
    } else if (g === 'month') {
      k = p.day.slice(0, 7)
      label = fmt(`${k}-01`, { month: 'short', year: 'numeric' })
    }
    const cur = groups.get(k) ?? { label, value: 0 }
    cur.value += Number(p[key] ?? 0)
    groups.set(k, cur)
  }
  return { unit: g, data: [...groups.entries()].map(([k, v]) => ({ key: k, label: v.label, value: v.value })) }
}

const per = (unit: string) => (unit === 'day' ? 'per day' : unit === 'week' ? 'per week' : 'per month')

type RoleRow = { day: string; applicants: number; recruiters: number; interviews: number }
type InterviewSummary = { by_status: Record<string, number>; by_mode: Record<string, number> }

const toList = (obj: Record<string, number> | undefined, label: (k: string) => string = (k) => k) =>
  Object.entries(obj ?? {}).map(([k, v]) => ({ label: label(k), value: Number(v) })).sort((a, b) => b.value - a.value)

export function ReportsPage() {
  const admin = useAdmin()
  const today = isoDay(new Date())
  const [preset, setPreset] = useState('30')
  const [gran, setGran] = useState<Gran>('auto')
  const [from, setFrom] = useState(daysAgo(29))
  const [to, setTo] = useState(today)

  const choosePreset = (v: string) => {
    setPreset(v)
    if (v !== 'custom') { setFrom(daysAgo(PRESETS[v])); setTo(today) }
  }

  const rangeError = !from || !to ? 'Choose both dates.' : from > to ? 'Start date must be before end date.'
    : (new Date(to).getTime() - new Date(from).getTime()) / 86400000 > 366 ? 'Range cannot exceed 366 days.' : ''

  const { data, loading, error, reload } = useAsync(async () => {
    if (rangeError) return null
    const client = db()
    const args = { p_from: from, p_to: to }
    const [series, summary, topJobs, topRecruiters, roles, ivSummary] = await Promise.all([
      client.rpc('admin_activity_series', args),
      client.rpc('admin_report_summary', args),
      client.rpc('admin_top_jobs', { ...args, p_limit: 10 }),
      client.rpc('admin_top_recruiters', { ...args, p_limit: 10 }),
      client.rpc('admin_role_series', args),
      client.rpc('admin_interview_summary', args),
    ])
    for (const r of [series, summary, topJobs, topRecruiters]) if (r.error) throw r.error
    return {
      series: (series.data ?? []) as SeriesPoint[],
      summary: summary.data as Summary,
      topJobs: (topJobs.data ?? []) as TopJob[],
      topRecruiters: (topRecruiters.data ?? []) as TopRecruiter[],
      // Added by migration 003; null if it has not been applied yet.
      roles: roles.error ? null : (roles.data ?? []) as RoleRow[],
      interviews: ivSummary.error ? null : ivSummary.data as InterviewSummary,
    }
  }, [from, to, rangeError, admin.refreshKey])

  const total = (k: 'users' | 'jobs' | 'applications') => (data?.series ?? []).reduce((s, p) => s + Number(p[k]), 0)
  const chart = (rows: DayRow[] | null | undefined, key: string, noun: string) => {
    const b = bucket(rows ?? [], key, gran)
    return <BarChart title={`${noun} ${per(b.unit)}`} data={b.data} />
  }
  const ivTotal = Object.values(data?.interviews?.by_status ?? {}).reduce((a, b) => a + Number(b), 0)

  return (
    <>
      <PageHeader title="Reports & analytics" description="Exact counts computed in the database for the selected date range (UTC days). Interviews are counted by their scheduled date." />
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Range" value={preset} onChange={choosePreset} options={[{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }, { value: 'custom', label: 'Custom' }]} />
          <DateInput label="From" value={from} onChange={(v) => { setPreset('custom'); setFrom(v) }} max={to} />
          <DateInput label="To" value={to} onChange={(v) => { setPreset('custom'); setTo(v) }} min={from} max={today} />
          <FilterSelect label="Group by" value={gran} onChange={(v) => setGran(v as Gran)} options={[{ value: 'auto', label: 'Automatic' }, { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
        </Toolbar>
      </Panel>
      {rangeError && <div className="adm-callout adm-callout-red"><Info size={16} /><span>{rangeError}</span></div>}
      {!!error && <ErrorBox error={error} onRetry={reload} />}

      <div className="adm-stats adm-stats-4">
        <StatCard label="New users" value={data ? total('users') : null} icon={<UserPlus size={17} />} loading={loading} />
        <StatCard label="Jobs created" value={data ? total('jobs') : null} icon={<Briefcase size={17} />} loading={loading} />
        <StatCard label="Applications" value={data ? total('applications') : null} icon={<ClipboardList size={17} />} loading={loading} />
        <StatCard label="Active applicants" value={data?.summary.active_applicants} icon={<Users size={17} />} hint={data ? `applied to ${data.summary.jobs_receiving_applications} job(s)` : undefined} loading={loading} />
      </div>

      <div className="adm-grid-3">
        <Panel title="User registrations">{chart(data?.series, 'users', 'New users')}</Panel>
        <Panel title="Jobs created">{chart(data?.series, 'jobs', 'Jobs')}</Panel>
        <Panel title="Applications">{chart(data?.series, 'applications', 'Applications')}</Panel>
      </div>

      {data && data.roles === null ? (
        <div className="adm-callout"><Info size={16} /><span>Applicant/recruiter growth and interview reports need migration 003 (see ADMIN_SETUP.md).</span></div>
      ) : (
        <div className="adm-grid-3">
          <Panel title="Applicant growth">{chart(data?.roles, 'applicants', 'New applicants')}</Panel>
          <Panel title="Recruiter growth">{chart(data?.roles, 'recruiters', 'New recruiters')}</Panel>
          <Panel title={<><CalendarClock size={15} /> Interviews</>}>{chart(data?.roles, 'interviews', 'Interviews scheduled')}</Panel>
        </div>
      )}

      <div className="adm-grid-3">
        <Panel title="New users by role"><BreakdownList items={toList(data?.summary.users_by_role, roleLabel)} /></Panel>
        <Panel title="Jobs created by status"><BreakdownList items={toList(data?.summary.jobs_by_status, (k) => k.charAt(0).toUpperCase() + k.slice(1))} /></Panel>
        <Panel title="Applications by status"><BreakdownList items={toList(data?.summary.applications_by_status, appStatusLabel)} /></Panel>
      </div>

      {data?.interviews && (
        <div className="adm-grid-2">
          <Panel title={`Interview outcomes (${ivTotal} in range)`}><BreakdownList items={toList(data.interviews.by_status, (k) => INTERVIEW_STATUS_META[k]?.label ?? k)} emptyLabel="No interviews in this range." /></Panel>
          <Panel title="Interview type"><BreakdownList items={toList(data.interviews.by_mode, (k) => (k === 'online' ? 'Online' : k === 'in_person' ? 'In person' : k))} emptyLabel="No interviews in this range." /></Panel>
        </div>
      )}

      <div className="adm-grid-2">
        <Panel title="Jobs with the most applications" flush>
          {data && data.topJobs.length === 0 ? <EmptyState title="No applications in this range" /> : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>#</th><th>Job</th><th className="adm-hide-sm">Status</th><th className="adm-num">Applications</th></tr></thead>
                <tbody>
                  {(data?.topJobs ?? []).map((j, i) => (
                    <tr key={j.job_id} className="adm-row-link" onClick={() => admin.openJob(j.job_id)}>
                      <td className="adm-muted">{i + 1}</td>
                      <td><strong>{j.title}</strong><span className="adm-cell-sub">{j.company}</span></td>
                      <td className="adm-hide-sm"><JobStatusBadge status={j.status} /></td>
                      <td className="adm-num">{Number(j.applications)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Recruiters with the most postings" flush>
          {data && data.topRecruiters.length === 0 ? <EmptyState title="No jobs posted in this range" /> : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead><tr><th>#</th><th>Recruiter</th><th className="adm-num">Jobs</th><th className="adm-num adm-hide-sm">Active</th><th className="adm-num">Apps</th></tr></thead>
                <tbody>
                  {(data?.topRecruiters ?? []).map((r, i) => (
                    <tr key={r.recruiter_id} className="adm-row-link" onClick={() => admin.openUser(r.recruiter_id)}>
                      <td className="adm-muted">{i + 1}</td>
                      <td><strong>{r.full_name || 'Recruiter'}</strong><span className="adm-cell-sub">{r.company_name}</span></td>
                      <td className="adm-num">{Number(r.jobs)}</td>
                      <td className="adm-num adm-hide-sm">{Number(r.active_jobs)}</td>
                      <td className="adm-num">{Number(r.applications)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      <p className="adm-muted adm-small adm-footnote">All figures are exact database counts, not estimates. “Recruiters with the most postings” counts jobs created in the range and all applications those jobs have received. Current job status is shown, which may differ from the status at creation time.</p>
    </>
  )
}
