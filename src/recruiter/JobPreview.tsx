import { Pencil, Trash2, Users } from 'lucide-react'
import { useAsync } from '../dashboard/hooks'
import { db, formatDate, formatDateTime, formatSalary } from '../dashboard/lib'
import { BreakdownList, DetailGrid, Drawer, ErrorBox, JobStatusBadge, LongText } from '../dashboard/ui'
import { useRecruiter } from './context'
import { STATUS_TRANSITIONS, useJobActions } from './jobActions'
import type { Job } from './types'
import { APP_STATUSES, appStatusLabel } from './workflow'

async function loadJob(id: string, recruiterId: string) {
  const client = db()
  const { data, error } = await client.from('jobs').select('*').eq('id', id).eq('recruiter_id', recruiterId).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('This job was not found among your jobs.')
  const { data: apps, error: appsError } = await client.from('applications').select('status').eq('job_id', id)
  if (appsError) throw appsError
  const counts = new Map<string, number>()
  for (const a of apps ?? []) counts.set(a.status as string, (counts.get(a.status as string) ?? 0) + 1)
  return { job: data as Job, total: apps?.length ?? 0, counts }
}

export function JobPreview({ id, onClose }: { id: string; onClose: () => void }) {
  const r = useRecruiter()
  const { data, loading, error, reload } = useAsync(() => loadJob(id, r.me.id), [id, r.refreshKey])
  const { busyId, changeStatus, remove } = useJobActions()
  const job = data?.job

  return (
    <Drawer open onClose={onClose} title={job?.title ?? 'Job'} subtitle={job && <span className="adm-inline-badges"><JobStatusBadge status={job.status} /> <span>{job.company}</span></span>}>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div>}
      {job && data && (
        <>
          <div className="adm-btn-row adm-btn-row-tight">
            <button type="button" className="adm-btn adm-btn-primary" onClick={() => r.navigate('applicants', { jobId: job.id, jobLabel: job.title })}><Users size={14} /> View applicants ({data.total})</button>
            <button type="button" className="adm-btn" onClick={() => r.navigate('post-job', { editJobId: job.id })}><Pencil size={14} /> Edit</button>
            {(STATUS_TRANSITIONS[job.status] ?? []).map((t) => (
              <button key={t.to} type="button" className="adm-btn" disabled={busyId === job.id} onClick={() => void changeStatus(job, t.to, t.label, t.note)}>{t.label}</button>
            ))}
            <button type="button" className="adm-btn adm-btn-danger" disabled={busyId === job.id || data.total > 0} title={data.total > 0 ? 'Jobs with applications cannot be deleted. Close the job instead.' : undefined} onClick={() => void remove(job, data.total).then((ok) => { if (ok) onClose() })}><Trash2 size={14} /> Delete</button>
          </div>
          <DetailGrid items={[
            ['Location', job.location],
            ['Salary', formatSalary(job.salary_min, job.salary_max)],
            ['Deadline', job.deadline ? formatDate(job.deadline) : 'No deadline'],
            ['Posted', formatDateTime(job.created_at)],
            ['Last updated', formatDateTime(job.updated_at)],
            ['Applications', data.total.toLocaleString()],
          ]} />
          <h3 className="adm-h3">Pipeline</h3>
          <BreakdownList
            emptyLabel="No applications yet."
            items={[...APP_STATUSES, ...[...data.counts.keys()].filter((k) => !(APP_STATUSES as readonly string[]).includes(k))]
              .map((s) => ({ label: appStatusLabel(s), value: data.counts.get(s) ?? 0 }))
              .filter((i) => i.value > 0)}
          />
          <h3 className="adm-h3">Description (as applicants see it)</h3>
          <LongText value={job.description} />
        </>
      )}
    </Drawer>
  )
}
