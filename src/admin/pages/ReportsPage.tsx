import { useState } from 'react'
import { Info } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { daysAgo, db, isoDay, roleLabel } from '../lib'
import type { SeriesPoint } from '../types'
import { BarChart, BreakdownList, DateInput, EmptyState, ErrorBox, FilterSelect, JobStatusBadge, PageHeader, Panel, StatCard, Toolbar } from '../../dashboard/ui'
import { Briefcase, ClipboardList, UserPlus, Users } from 'lucide-react'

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

/** Group daily points into weeks when the range is long, so bars stay readable. */
function bucket(points: SeriesPoint[], key: 'users' | 'jobs' | 'applications') {
  const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  if (points.length <= 45) return points.map((p) => ({ key: p.day, label: fmt(p.day), value: Number(p[key]) }))
  const out: { key: string; label: string; value: number }[] = []
  for (let i = 0; i < points.length; i += 7) {
    const chunk = points.slice(i, i + 7)
    out.push({ key: chunk[0].day, label: `Week of ${fmt(chunk[0].day)}`, value: chunk.reduce((s, p) => s + Number(p[key]), 0) })
  }
  return out
}

const toList = (obj: Record<string, number> | undefined, label: (k: string) => string = (k) => k) =>
  Object.entries(obj ?? {}).map(([k, v]) => ({ label: label(k), value: Number(v) })).sort((a, b) => b.value - a.value)

export function ReportsPage() {
  const admin = useAdmin()
  const today = isoDay(new Date())
  const [preset, setPreset] = useState('30')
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
    const [series, summary, topJobs, topRecruiters] = await Promise.all([
      client.rpc('admin_activity_series', args),
      client.rpc('admin_report_summary', args),
      client.rpc('admin_top_jobs', { ...args, p_limit: 10 }),
      client.rpc('admin_top_recruiters', { ...args, p_limit: 10 }),
    ])
    for (const r of [series, summary, topJobs, topRecruiters]) if (r.error) throw r.error
    return {
      series: (series.data ?? []) as SeriesPoint[],
      summary: summary.data as Summary,
      topJobs: (topJobs.data ?? []) as TopJob[],
      topRecruiters: (topRecruiters.data ?? []) as TopRecruiter[],
    }
  }, [from, to, rangeError, admin.refreshKey])

  const total = (k: 'users' | 'jobs' | 'applications') => (data?.series ?? []).reduce((s, p) => s + Number(p[k]), 0)
  const weekly = (data?.series.length ?? 0) > 45

  return (
    <>
      <PageHeader title="Reports & analytics" description="Exact counts computed in the database for the selected date range (UTC days)." />
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Range" value={preset} onChange={choosePreset} options={[{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: '365', label: 'Last 12 months' }, { value: 'custom', label: 'Custom' }]} />
          <DateInput label="From" value={from} onChange={(v) => { setPreset('custom'); setFrom(v) }} max={to} />
          <DateInput label="To" value={to} onChange={(v) => { setPreset('custom'); setTo(v) }} min={from} max={today} />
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
        <Panel title="User registrations"><BarChart title={weekly ? 'New users per week' : 'New users per day'} data={bucket(data?.series ?? [], 'users')} /></Panel>
        <Panel title="Jobs created"><BarChart title={weekly ? 'Jobs per week' : 'Jobs per day'} data={bucket(data?.series ?? [], 'jobs')} /></Panel>
        <Panel title="Applications"><BarChart title={weekly ? 'Applications per week' : 'Applications per day'} data={bucket(data?.series ?? [], 'applications')} /></Panel>
      </div>

      <div className="adm-grid-3">
        <Panel title="New users by role"><BreakdownList items={toList(data?.summary.users_by_role, roleLabel)} /></Panel>
        <Panel title="Jobs created by status"><BreakdownList items={toList(data?.summary.jobs_by_status, (k) => k.charAt(0).toUpperCase() + k.slice(1))} /></Panel>
        <Panel title="Applications by status"><BreakdownList items={toList(data?.summary.applications_by_status)} /></Panel>
      </div>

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
