import { useState } from 'react'
import { db, errorMessage } from '../dashboard/lib'
import { useRecruiter } from './context'
import type { Job, JobStatus } from './types'

export const STATUS_TRANSITIONS: Record<string, { to: JobStatus; label: string; note: string }[]> = {
  draft: [{ to: 'active', label: 'Publish', note: 'The job becomes visible on Job Lagbe and starts accepting applications.' }],
  active: [
    { to: 'closed', label: 'Close', note: 'The job is hidden from public listings and stops accepting applications. Existing applications, interviews and history are kept.' },
    { to: 'draft', label: 'Unpublish', note: 'The job is hidden from public listings and moved back to drafts. Existing applications are kept.' },
  ],
  closed: [{ to: 'active', label: 'Reopen', note: 'The job becomes visible again and accepts new applications.' }],
}

/** Status changes and deletion for the recruiter's own jobs (ownership enforced in the query AND the database). */
export function useJobActions() {
  const r = useRecruiter()
  const [busyId, setBusyId] = useState<string | null>(null)

  const changeStatus = async (job: Pick<Job, 'id' | 'title' | 'deadline'>, to: JobStatus, label: string, note: string) => {
    if (busyId) return
    if (to === 'active' && job.deadline && new Date(`${job.deadline.slice(0, 10)}T23:59:59`) < new Date()) {
      r.toast('This job’s deadline has passed. Edit the job and choose a new deadline before publishing it.', 'error')
      return
    }
    const { confirmed } = await r.confirm({ title: `${label}: ${job.title}`, message: note, confirmLabel: label, danger: to === 'closed' })
    if (!confirmed) return
    setBusyId(job.id)
    try {
      await r.ensureRecruiter()
      const { data, error } = await db().from('jobs')
        .update({ status: to, updated_at: new Date().toISOString() })
        .eq('id', job.id).eq('recruiter_id', r.me.id)
        .select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Job not found among your jobs.')
      r.toast(to === 'active' ? 'Job published.' : to === 'closed' ? 'Job closed. Applications are kept.' : 'Job moved to drafts.', 'success')
      r.notifyChanged()
    } catch (e) {
      r.toast(`Could not update the job: ${errorMessage(e)}`, 'error')
    } finally { setBusyId(null) }
  }

  const remove = async (job: Pick<Job, 'id' | 'title'>, applicationCount: number): Promise<boolean> => {
    if (applicationCount > 0) {
      r.toast(`“${job.title}” has ${applicationCount} application(s). Close it instead so the application history is preserved.`, 'info')
      return false
    }
    const { confirmed } = await r.confirm({
      title: 'Delete job permanently',
      message: `Delete “${job.title}”? It has no applications. Any applicant bookmarks of this job will also be removed. This cannot be undone.`,
      confirmLabel: 'Delete job',
      danger: true,
      requireText: 'DELETE',
    })
    if (!confirmed) return false
    setBusyId(job.id)
    try {
      await r.ensureRecruiter()
      const { error } = await db().rpc('recruiter_delete_job', { p_job_id: job.id })
      if (error) throw error
      r.toast('Job deleted.', 'success')
      r.notifyChanged()
      return true
    } catch (e) {
      r.toast(`Could not delete the job: ${errorMessage(e)}`, 'error')
      return false
    } finally { setBusyId(null) }
  }

  return { busyId, changeStatus, remove }
}
