import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { CalendarClock, Eye, FileText, FileX, GripVertical, Kanban, List, Loader2, Users } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch, db, errorMessage, formatDate, one } from '../../dashboard/lib'
import { Avatar, EmptyState, ErrorBox, FilterSelect, PageHeader, Panel, SearchBox, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { needsInterviewScheduling } from '../../lib/pipeline'
import { useRecruiter } from '../context'
import type { ApplicantProfile, RecruiterParams, ResumeMeta } from '../types'
import {
  allowedTargets, APP_STATUS_META, ApplicationStatusBadge, appStatusLabel, canTransition, formatInterviewTime,
  isDecisionMove, PIPELINE_STAGES, setApplicationStatus, type AppStatus,
} from '../workflow'

/* Recruiter screening board. Reads the same `applications` rows as every
 * other dashboard (RLS limits them to the recruiter's own jobs) and changes
 * status only through recruiter_set_application_status, which enforces the
 * permitted moves on the server. No email is sent by moving a card. */

const LIMIT = 500
const VIEW_KEY = 'joblagbe.recruiter.pipelineView'

type Card = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string } | null
  applicant: Pick<ApplicantProfile, 'id' | 'full_name' | 'headline' | 'location' | 'profile_photo_url'> | null
  resume: Pick<ResumeMeta, 'id' | 'file_name'> | null
  interviews: { id: string; status: string; scheduled_at: string; ends_at: string | null }[]
}

const COLUMNS: AppStatus[] = [...PIPELINE_STAGES, 'rejected']

const hasInterview = (c: Card) => c.interviews.some((i) => i.status === 'scheduled' || i.status === 'completed')
const nextInterview = (c: Card) =>
  c.interviews.filter((i) => i.status === 'scheduled').sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0] ?? null

export function PipelinePage({ params }: { params: RecruiterParams }) {
  const r = useRecruiter()
  const [view, setView] = useState<'board' | 'list'>(() => (localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'board'))
  const [jobId, setJobId] = useState(params.jobId ?? 'all')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const term = useDebounced(search)

  // Optimistic overrides: application id → status shown while the server call runs.
  const [overrides, setOverrides] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Set<string>>(new Set())
  const [dragId, setDragId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<string | null>(null)
  const liveRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => { localStorage.setItem(VIEW_KEY, view) }, [view])

  const jobs = useAsync(async () => {
    const { data, error } = await db().from('jobs').select('id, title, status').eq('recruiter_id', r.me.id).order('created_at', { ascending: false }).limit(300)
    if (error) throw error
    return (data ?? []) as { id: string; title: string; status: string }[]
  }, [])

  const { data, loading, error, reload } = useAsync(async () => {
    let q = db().from('applications').select(
      `id, status, applied_at, resume_id,
       job:jobs!inner(id, title, recruiter_id),
       applicant:profiles(id, full_name, headline, location, profile_photo_url),
       resume:resumes(id, file_name),
       interviews(id, status, scheduled_at, ends_at)`,
      { count: 'exact' },
    ).eq('job.recruiter_id', r.me.id)
    if (jobId !== 'all') q = q.eq('job_id', jobId)
    const { data: rows, count, error: e } = await q.order('applied_at', { ascending: false }).order('id').limit(LIMIT)
    if (e) throw e
    return {
      cards: (rows ?? []).map((a) => ({
        ...a, job: one(a.job), applicant: one(a.applicant), resume: one(a.resume), interviews: (a.interviews ?? []) as Card['interviews'],
      })) as Card[],
      total: count ?? 0,
    }
  }, [jobId, r.refreshKey])

  // Fresh server data replaces optimistic values.
  useEffect(() => { setOverrides({}) }, [data])

  const cards = useMemo(() => {
    const needle = cleanSearch(term).toLowerCase()
    return (data?.cards ?? [])
      .map((c) => (overrides[c.id] ? { ...c, status: overrides[c.id] } : c))
      .filter((c) => !needle || (c.applicant?.full_name ?? '').toLowerCase().includes(needle) || (c.applicant?.headline ?? '').toLowerCase().includes(needle))
  }, [data, overrides, term])

  const visible = status === 'all' ? cards : cards.filter((c) => c.status === status)
  const byStatus = useMemo(() => {
    const m = new Map<string, Card[]>()
    for (const s of COLUMNS) m.set(s, [])
    for (const c of cards) (m.get(c.status) ?? m.set(c.status, []).get(c.status)!).push(c)
    return m
  }, [cards])
  const legacy = [...byStatus.keys()].filter((s) => !(COLUMNS as string[]).includes(s) && (byStatus.get(s)?.length ?? 0) > 0)

  const announce = (msg: string) => { if (liveRef.current) liveRef.current.textContent = msg }

  const move = async (card: Card, to: AppStatus) => {
    if (pending.has(card.id) || card.status === to) return
    const name = card.applicant?.full_name || 'Applicant'
    const jobTitle = card.job?.title ?? 'this job'
    if (!canTransition(card.status, to)) {
      r.toast(`An application cannot move from “${appStatusLabel(card.status)}” to “${appStatusLabel(to)}”.`, 'error')
      return
    }
    if (needsInterviewScheduling(to, hasInterview(card))) {
      // The interview stage comes from a real interview: open the scheduler.
      r.openInterviewForm({ applicationId: card.id, applicantName: name, jobTitle })
      return
    }
    let note = ''
    if (isDecisionMove(to)) {
      const copy = {
        offered: { title: 'Move to offer', msg: `Move ${name} to the offer stage for “${jobTitle}”? They get an in-app notification. No email is sent — share the offer details with them yourself.`, danger: false },
        hired: { title: 'Mark as hired', msg: `Mark ${name} as hired for “${jobTitle}”? They will get an in-app notification.`, danger: false },
        rejected: { title: 'Reject application', msg: `Reject ${name}'s application for “${jobTitle}”? They will get a polite in-app notification. No email is sent.`, danger: true },
      }[to as 'offered' | 'hired' | 'rejected']
      const res = await r.confirm({ title: copy.title, message: copy.msg, confirmLabel: copy.title, danger: copy.danger, inputLabel: 'Private note (optional, visible to you only)' })
      if (!res.confirmed) return
      note = res.input
    }

    const before = card.status
    setOverrides((o) => ({ ...o, [card.id]: to }))
    setPending((p) => new Set(p).add(card.id))
    announce(`Moving ${name} to ${appStatusLabel(to)}…`)
    try {
      await r.ensureRecruiter()
      await setApplicationStatus(card.id, to, note)
      announce(`${name} moved to ${appStatusLabel(to)}.`)
      r.toast(`${name} moved to ${appStatusLabel(to)}.`, 'success')
      r.notifyChanged()
    } catch (e) {
      setOverrides((o) => ({ ...o, [card.id]: before })) // roll back
      announce(`Could not move ${name}. It is back in ${appStatusLabel(before)}.`)
      r.toast(`Could not move ${name}: ${errorMessage(e)}`, 'error')
    } finally {
      setPending((p) => { const n = new Set(p); n.delete(card.id); return n })
    }
  }

  const dragged = dragId ? cards.find((c) => c.id === dragId) ?? null : null
  const onDragOver = (col: string) => (e: DragEvent) => {
    if (!dragged || !canTransition(dragged.status, col)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (overCol !== col) setOverCol(col)
  }
  const onDrop = (col: AppStatus) => (e: DragEvent) => {
    e.preventDefault()
    const card = dragged
    setDragId(null); setOverCol(null)
    if (card) void move(card, col)
  }

  const jobOptions = [{ value: 'all', label: 'All my jobs' }, ...(jobs.data ?? []).map((j) => ({ value: j.id, label: `${j.title}${j.status !== 'active' ? ` (${j.status})` : ''}` }))]
  if (params.jobId && !jobOptions.some((o) => o.value === params.jobId)) jobOptions.push({ value: params.jobId, label: params.jobLabel ?? 'Selected job' })
  const statusOptions = [{ value: 'all', label: 'All stages' }, ...COLUMNS.map((s) => ({ value: s, label: APP_STATUS_META[s].label }))]
  const filtered = !!term || status !== 'all'

  const stageSelect = (c: Card, compact = false) => {
    const targets = allowedTargets(c.status)
    return (
      <label className={`adm-pipe-move ${compact ? 'is-compact' : ''}`} onClick={(e) => e.stopPropagation()}>
        <span className="adm-sr-only">Move {c.applicant?.full_name || 'applicant'} to stage</span>
        <select
          value=""
          disabled={pending.has(c.id) || targets.length === 0}
          onChange={(e) => { const v = e.target.value as AppStatus; e.target.value = ''; if (v) void move(c, v) }}
        >
          <option value="">Move to…</option>
          {targets.map((s) => (
            <option key={s} value={s}>{APP_STATUS_META[s].label}{needsInterviewScheduling(s, hasInterview(c)) ? ' (schedule)' : ''}</option>
          ))}
        </select>
      </label>
    )
  }

  const resumeBadge = (c: Card) =>
    c.resume ? <span className="adm-resume-yes" title={c.resume.file_name}><FileText size={12} /> Resume</span>
      : <span className="adm-muted" title={c.resume_id ? 'The attached resume is no longer available' : 'No resume attached'}><FileX size={12} className="adm-inline-icon" />{c.resume_id ? 'Unavailable' : 'No resume'}</span>

  const cardEl = (c: Card) => {
    const iv = nextInterview(c)
    const busy = pending.has(c.id)
    const name = c.applicant?.full_name || 'Applicant'
    return (
      <li
        key={c.id}
        className={`adm-pipe-card ${busy ? 'is-busy' : ''} ${dragId === c.id ? 'is-dragging' : ''}`}
        draggable={!busy}
        onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setDragId(c.id) }}
        onDragEnd={() => { setDragId(null); setOverCol(null) }}
      >
        <div className="adm-pipe-card-head">
          <GripVertical size={14} className="adm-pipe-grip" aria-hidden />
          <Avatar name={c.applicant?.full_name} url={c.applicant?.profile_photo_url} size={28} />
          <button type="button" className="adm-pipe-name" onClick={() => r.openApplication(c.id)} aria-label={`Open application from ${name}`}>
            <strong>{name}</strong>
            <span>{c.applicant?.headline || c.applicant?.location || 'Profile incomplete'}</span>
          </button>
          {busy && <Loader2 size={14} className="adm-spin" aria-label="Saving" />}
        </div>
        {jobId === 'all' && c.job && <p className="adm-pipe-job">{c.job.title}</p>}
        <div className="adm-pipe-meta">
          <span>Applied {formatDate(c.applied_at)}</span>
          {resumeBadge(c)}
        </div>
        {iv && <p className="adm-pipe-iv"><CalendarClock size={12} /> {formatInterviewTime(iv.scheduled_at, iv.ends_at)}</p>}
        {stageSelect(c)}
      </li>
    )
  }

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Move applicants through your hiring stages. Drag a card, or use “Move to…” on each card. Applicants get an in-app notification for key steps; no emails are sent."
        actions={
          <div className="adm-segment" role="group" aria-label="View">
            <button type="button" className={`adm-seg-btn ${view === 'board' ? 'is-active' : ''}`} aria-pressed={view === 'board'} onClick={() => setView('board')}><Kanban size={14} /> Board</button>
            <button type="button" className={`adm-seg-btn ${view === 'list' ? 'is-active' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={14} /> List</button>
          </div>
        }
      />
      <p ref={liveRef} className="adm-sr-only" aria-live="polite" />
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Job" value={jobId} onChange={setJobId} options={jobOptions} />
          <SearchBox label="Search applicants" value={search} onChange={setSearch} placeholder="Name or headline…" />
          <FilterSelect label="Stage" value={status} onChange={setStatus} options={statusOptions} />
        </Toolbar>
        {data && data.total > LIMIT && (
          <p className="adm-callout adm-pipe-note">Showing the {LIMIT} most recent of {data.total} applications. Choose a job to see all of its applicants.</p>
        )}
        {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : loading && !data ? (
          view === 'board'
            ? <div className="adm-pipe-board" aria-busy="true">{COLUMNS.slice(0, 4).map((s) => <div key={s} className="adm-pipe-col"><div className="adm-pipe-col-head"><span className="adm-skel" /></div><span className="adm-skel adm-pipe-skel" /><span className="adm-skel adm-pipe-skel" /></div>)}</div>
            : <table className="adm-table"><tbody><SkeletonRows cols={5} /></tbody></table>
        ) : data && data.cards.length === 0 ? (
          <EmptyState
            icon={<Users size={20} />}
            title={jobId === 'all' ? 'No applications yet' : 'No applications for this job yet'}
            message="Applications to your active jobs will appear here."
            action={<button type="button" className="adm-btn adm-btn-sm" onClick={() => r.navigate('jobs')}>View my jobs</button>}
          />
        ) : view === 'board' ? (
          <div className={`adm-pipe-board ${loading ? 'is-loading' : ''}`}>
            {COLUMNS.filter((s) => status === 'all' || s === status).map((s) => {
              const list = byStatus.get(s) ?? []
              const canDrop = !!dragged && canTransition(dragged.status, s)
              return (
                <section
                  key={s}
                  className={`adm-pipe-col ${s === 'rejected' ? 'is-terminal' : ''} ${canDrop ? 'can-drop' : ''} ${dragged && !canDrop && dragged.status !== s ? 'no-drop' : ''} ${overCol === s ? 'is-over' : ''}`}
                  aria-label={`${APP_STATUS_META[s].label}: ${list.length} applicant${list.length === 1 ? '' : 's'}`}
                  onDragOver={onDragOver(s)}
                  onDragLeave={() => { if (overCol === s) setOverCol(null) }}
                  onDrop={onDrop(s)}
                >
                  <header className="adm-pipe-col-head">
                    <ApplicationStatusBadge status={s} />
                    <span className="adm-pipe-count">{list.length}</span>
                  </header>
                  {list.length === 0
                    ? <p className="adm-pipe-empty">{filtered ? 'No matches' : 'No applicants'}</p>
                    : <ul className="adm-pipe-list">{list.map(cardEl)}</ul>}
                </section>
              )
            })}
            {status === 'all' && legacy.map((s) => (
              <section key={s} className="adm-pipe-col is-terminal" aria-label={`${s}: ${byStatus.get(s)!.length}`}>
                <header className="adm-pipe-col-head"><ApplicationStatusBadge status={s} /><span className="adm-pipe-count">{byStatus.get(s)!.length}</span></header>
                <ul className="adm-pipe-list">{byStatus.get(s)!.map(cardEl)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Applicant</th><th className="adm-hide-sm">Job</th><th className="adm-hide-md">Applied</th><th>Stage</th><th className="adm-hide-md">Resume</th><th>Move</th><th><span className="adm-sr-only">Open</span></th></tr></thead>
              <tbody className={loading ? 'is-loading' : ''}>
                {visible.map((c) => {
                  const iv = nextInterview(c)
                  return (
                    <tr key={c.id}>
                      <td>
                        <div className="adm-cell-user">
                          <Avatar name={c.applicant?.full_name} url={c.applicant?.profile_photo_url} size={30} />
                          <div>
                            <strong>{c.applicant?.full_name || 'Applicant'}</strong>
                            <span className="adm-cell-sub">{c.applicant?.headline || 'Profile incomplete'}</span>
                            {iv && <span className="adm-cell-sub"><CalendarClock size={11} className="adm-inline-icon" />{formatInterviewTime(iv.scheduled_at, iv.ends_at)}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="adm-hide-sm"><span className="adm-ellipsis">{c.job?.title}</span></td>
                      <td className="adm-hide-md adm-nowrap">{formatDate(c.applied_at)}</td>
                      <td><span className="adm-inline-badges"><ApplicationStatusBadge status={c.status} />{pending.has(c.id) && <Loader2 size={13} className="adm-spin" aria-label="Saving" />}</span></td>
                      <td className="adm-hide-md">{resumeBadge(c)}</td>
                      <td>{stageSelect(c, true)}</td>
                      <td><button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" title="Open" aria-label={`Open application from ${c.applicant?.full_name || 'applicant'}`} onClick={() => r.openApplication(c.id)}><Eye size={15} /></button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {visible.length === 0 && <EmptyState icon={<Users size={20} />} title="No matching applicants" message="Try clearing the search or stage filter." />}
          </div>
        )}
      </Panel>
    </>
  )
}
