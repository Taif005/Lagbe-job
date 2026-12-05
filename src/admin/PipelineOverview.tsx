import { Activity, BarChart3, Briefcase } from 'lucide-react'
import { useAdmin, useAsync } from './hooks'
import { db, isMissingMigration, relativeTime } from './lib'
import { EmptyState, ErrorBox, Panel } from '../dashboard/ui'
import { APP_STATUSES, appStatusLabel, ApplicationStatusBadge } from '../dashboard/status'

/* Admin recruitment overview: real totals from admin_application_pipeline_summary
 * (admin-only, migration 008). Clicking a stage or job filters the table below. */

type JobRow = { id: string; title: string; company: string; job_status: string; total: number; by_status: Record<string, number> | null }
type EventRow = { id: number; application_id: string; from_status: string | null; to_status: string | null; created_at: string; job_title: string; applicant_name: string | null; actor_name: string | null }
type Summary = {
  total: number
  last_7d: number
  last_30d: number
  by_status: Record<string, number>
  by_job: JobRow[]
  jobs_with_applications: number
  recent: EventRow[]
}

const STAGE_COLOR: Record<string, string> = {
  submitted: '#c9a24a', reviewed: '#9a9a90', shortlisted: '#7d8f5a', interview: '#4a7aa8',
  offered: '#5e7f3b', hired: '#2f6b2a', rejected: '#b0574b',
}

export function PipelineOverview({ status, onStatus, onJob }: { status: string; onStatus: (s: string) => void; onJob: (id: string, label: string) => void }) {
  const admin = useAdmin()
  const { data, loading, error, reload } = useAsync(async () => {
    const { data: d, error: e } = await db().rpc('admin_application_pipeline_summary', { p_job_limit: 10, p_activity_limit: 12 })
    if (e) throw e
    return d as Summary
  }, [admin.refreshKey])

  if (error) {
    return isMissingMigration(error)
      ? <p className="adm-callout">The recruitment overview needs the pipeline database update. Run <code>20261209_008_application_pipeline.sql</code> (see PIPELINE_SETUP.md).</p>
      : <ErrorBox error={error} onRetry={reload} />
  }

  const stages = [...APP_STATUSES, ...Object.keys(data?.by_status ?? {}).filter((s) => !(APP_STATUSES as readonly string[]).includes(s))]
  const count = (s: string) => data?.by_status?.[s] ?? 0
  const active = data ? data.total - count('hired') - count('rejected') : 0

  return (
    <>
      <Panel title={<><BarChart3 size={15} className="adm-inline-icon" /> Recruitment overview</>}>
        <p className="adm-muted adm-small" style={{ marginTop: 0 }}>
          {loading && !data ? 'Loading…' : data ? `${data.total} applications in total · ${active} still in progress · ${data.last_7d} in the last 7 days · ${data.jobs_with_applications} jobs with applicants. Click a stage to filter the table.` : null}
        </p>
        <div className="adm-stage-strip" role="group" aria-label="Applications by stage">
          {stages.map((s) => (
            <button key={s} type="button" className={`adm-stage-tile ${status === s ? 'is-active' : ''}`} aria-pressed={status === s} onClick={() => onStatus(status === s ? 'all' : s)}>
              <ApplicationStatusBadge status={s} />
              <strong>{loading && !data ? <span className="adm-skel adm-skel-num" /> : count(s)}</strong>
            </button>
          ))}
        </div>
      </Panel>

      <div className="adm-grid-2">
        <Panel title={<><Briefcase size={15} className="adm-inline-icon" /> Applications by job</>} flush>
          {data && data.by_job.length === 0 ? <EmptyState title="No applications yet" /> : (
            <ul className="adm-list">
              {(data?.by_job ?? []).map((j) => (
                <li key={j.id}>
                  <button type="button" className="adm-list-btn" onClick={() => onJob(j.id, j.title)} title="Show this job's applications below">
                    <span className="adm-list-main"><strong>{j.title}</strong><span>{j.company} · {j.total} applicant{j.total === 1 ? '' : 's'}</span></span>
                    <span className="adm-stage-bar" role="img" aria-label={stages.filter((s) => j.by_status?.[s]).map((s) => `${appStatusLabel(s)} ${j.by_status![s]}`).join(', ')}>
                      {stages.filter((s) => j.by_status?.[s]).map((s) => (
                        <span key={s} style={{ width: `${(j.by_status![s] / j.total) * 100}%`, background: STAGE_COLOR[s] ?? '#888' }} title={`${appStatusLabel(s)}: ${j.by_status![s]}`} />
                      ))}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={<><Activity size={15} className="adm-inline-icon" /> Recent stage changes</>} flush>
          {data && data.recent.length === 0 ? <EmptyState title="No activity recorded yet" /> : (
            <ul className="adm-list">
              {(data?.recent ?? []).map((e) => (
                <li key={e.id}>
                  <button type="button" className="adm-list-btn" onClick={() => admin.openApplication(e.application_id)}>
                    <span className="adm-list-main">
                      <strong>{e.applicant_name || 'Applicant'} · {e.job_title}</strong>
                      <span>
                        {e.from_status ? `${appStatusLabel(e.from_status)} → ${appStatusLabel(e.to_status)}` : 'Applied'}
                        {e.actor_name && e.from_status ? ` by ${e.actor_name}` : ''} · {relativeTime(e.created_at)}
                      </span>
                    </span>
                    <ApplicationStatusBadge status={e.to_status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
