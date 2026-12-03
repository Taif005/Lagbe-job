import { useState } from 'react'
import { History, PlayCircle, Trash2 } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, errorMessage, formatDateTime } from '../../dashboard/lib'
import { Badge, BarChart, Drawer, EmptyState, ErrorBox, FilterSelect, Pagination, Panel, SkeletonRows, Toolbar } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { usePractice } from './PracticePage'
import { AnswerFeedback } from './Feedback'
import { categoryLabel, DIFFICULTY_LABEL, fetchSession, type PracticeSession } from './data'

const tone = (s: number): 'green' | 'olive' | 'amber' | 'red' => (s >= 80 ? 'green' : s >= 60 ? 'olive' : s >= 35 ? 'amber' : 'red')

export function PracticeHistory() {
  const a = useApplicant()
  const p = usePractice()
  const pageSize = a.prefs.pageSize
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)

  const sessions = useAsync(async () => {
    let q = db().from('interview_practice_sessions').select('*', { count: 'exact' }).eq('user_id', a.me.id)
    if (status !== 'all') q = q.eq('status', status)
    const { data, count, error } = await q.order('started_at', { ascending: false }).range(page * pageSize, page * pageSize + pageSize - 1)
    if (error) throw error
    return { rows: (data ?? []) as PracticeSession[], total: count ?? 0 }
  }, [status, page, pageSize, p.version])

  // Best and average score per day (all submitted answers, last 90 days).
  const trend = useAsync(async () => {
    const since = new Date(Date.now() - 90 * 86400000).toISOString()
    const { data, error } = await db().from('interview_practice_answers').select('score, submitted_at').eq('user_id', a.me.id).gte('submitted_at', since).order('submitted_at')
    if (error) throw error
    const days = new Map<string, number[]>()
    for (const r of data ?? []) {
      const d = new Date(r.submitted_at as string).toLocaleDateString('en-CA')
      days.set(d, [...(days.get(d) ?? []), r.score as number])
    }
    return [...days.entries()].map(([d, scores]) => ({ d, avg: Math.round(scores.reduce((x, y) => x + y, 0) / scores.length), best: Math.max(...scores), n: scores.length }))
  }, [p.version])

  const remove = async (s: PracticeSession) => {
    const { confirmed } = await a.confirm({ title: 'Delete practice session', message: `Delete this session from ${formatDateTime(s.started_at)} and its ${s.questions_completed} answer(s)? Your statistics will be recalculated without it. This cannot be undone.`, confirmLabel: 'Delete', danger: true })
    if (!confirmed) return
    try {
      const { error } = await db().from('interview_practice_sessions').delete().eq('id', s.id)
      if (error) throw error
      a.toast('Session deleted.', 'success')
      setOpenId(null)
      p.refresh()
    } catch (e) {
      a.toast(`Could not delete: ${errorMessage(e)}`, 'error')
    }
  }

  const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  return (
    <>
      {trend.data && trend.data.length > 0 && (
        <div className="adm-grid-2">
          <Panel title="Average score per day"><BarChart title="Average keyword coverage by day (last 90 days)" unit="%" summary="average" fixedMax={100} data={trend.data.map((t) => ({ key: t.d, label: `${fmtDay(t.d)} (${t.n} answers)`, value: t.avg }))} /></Panel>
          <Panel title="Best score per day"><BarChart title="Best keyword coverage by day (last 90 days)" unit="%" summary="average" fixedMax={100} data={trend.data.map((t) => ({ key: t.d, label: fmtDay(t.d), value: t.best }))} /></Panel>
        </div>
      )}
      <Panel flush>
        <Toolbar>
          <FilterSelect label="Status" value={status} onChange={(v) => { setStatus(v); setPage(0) }} options={[{ value: 'all', label: 'All sessions' }, { value: 'completed', label: 'Completed' }, { value: 'in_progress', label: 'In progress' }]} />
        </Toolbar>
        {sessions.error ? <div className="adm-pad"><ErrorBox error={sessions.error} onRetry={sessions.reload} /></div> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th>Date</th><th>Category</th><th className="adm-hide-sm">Difficulty</th><th className="adm-num">Answered</th><th className="adm-num adm-hide-sm">Skipped</th><th className="adm-num">Average</th><th className="adm-hide-sm">Status</th></tr></thead>
              {sessions.loading && !sessions.data ? <SkeletonRows cols={7} /> : (
                <tbody className={sessions.loading ? 'is-loading' : ''}>
                  {(sessions.data?.rows ?? []).map((s) => (
                    <tr key={s.id} className="adm-row-link" tabIndex={0} onClick={() => setOpenId(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(s.id) }}>
                      <td className="adm-nowrap">{formatDateTime(s.started_at)}</td>
                      <td>{categoryLabel(s.category)}<span className="adm-cell-sub">{s.mode === 'learning' ? 'Learning mode' : 'Practice mode'}</span></td>
                      <td className="adm-hide-sm">{s.difficulty ? DIFFICULTY_LABEL[s.difficulty] : 'Any'}</td>
                      <td className="adm-num">{s.questions_completed}/{s.question_ids.length}</td>
                      <td className="adm-num adm-hide-sm">{s.questions_skipped}</td>
                      <td className="adm-num">{s.average_score != null ? <Badge tone={tone(Number(s.average_score))}>{Math.round(Number(s.average_score))}%</Badge> : '—'}</td>
                      <td className="adm-hide-sm">{s.status === 'completed' ? <Badge tone="green">Completed</Badge> : s.status === 'in_progress' ? <Badge tone="amber">In progress</Badge> : <Badge>Abandoned</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
            {sessions.data && sessions.data.rows.length === 0 && <EmptyState icon={<History size={20} />} title="No practice sessions yet" action={<button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => p.start({})}><PlayCircle size={13} /> Start practicing</button>} />}
          </div>
        )}
        {sessions.data && <Pagination page={page} pageSize={pageSize} total={sessions.data.total} onPage={setPage} />}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">“Answered” counts submitted answers only. A session's average uses its submitted answers; skipped questions are excluded. Practising a question again creates a new attempt — all attempts are kept and included in your overall statistics.</p>
      {openId && <SessionDetail id={openId} onClose={() => setOpenId(null)} onDelete={remove} />}
    </>
  )
}

function SessionDetail({ id, onClose, onDelete }: { id: string; onClose: () => void; onDelete: (s: PracticeSession) => void }) {
  const p = usePractice()
  const { data, loading, error, reload } = useAsync(() => fetchSession(id), [id])
  const answers = new Map((data?.answers ?? []).map((x) => [x.question_id, x]))
  return (
    <Drawer open onClose={onClose} title="Session details" subtitle={data && `${categoryLabel(data.session.category)} · ${formatDateTime(data.session.started_at)}`}
      footer={data && (
        <div className="adm-btn-row adm-btn-row-tight">
          {data.session.status === 'in_progress' && <button type="button" className="adm-btn adm-btn-primary" onClick={() => { onClose(); p.openSession(id) }}><PlayCircle size={14} /> Resume</button>}
          <button type="button" className="adm-btn adm-btn-danger" onClick={() => onDelete(data.session)}><Trash2 size={14} /> Delete session</button>
        </div>
      )}>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {loading && !data && <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div>}
      {data && (
        <>
          <p className="adm-small">Answered {data.session.questions_completed} of {data.session.question_ids.length} · skipped {data.session.questions_skipped} · average {data.session.average_score != null ? `${Math.round(Number(data.session.average_score))}%` : '—'}</p>
          {data.questions.map((q, i) => {
            const ans = answers.get(q.id)
            return (
              <details key={q.id} className="adm-history-q" open={data.questions.length === 1}>
                <summary><span className="adm-result-num">{i + 1}</span><span className="adm-history-title">{q.question}</span>{ans ? <Badge tone={tone(ans.score)}>{ans.score}%</Badge> : <Badge>Not answered</Badge>}</summary>
                {ans ? <AnswerFeedback question={q} answer={ans} /> : <p className="adm-muted adm-small">This question was skipped or not reached.</p>}
                <button type="button" className="adm-btn adm-btn-sm adm-mt" onClick={() => p.start({ questionIds: [q.id], mode: 'practice' })}>Practise this question again</button>
              </details>
            )
          })}
        </>
      )}
    </Drawer>
  )
}
