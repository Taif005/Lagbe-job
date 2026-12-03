import { Award, BookmarkCheck, CheckSquare, Layers, PlayCircle, RotateCcw, Target } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, formatDateTime, relativeTime } from '../../dashboard/lib'
import { BarChart, Badge, EmptyState, ErrorBox, Panel, StatCard } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { usePractice } from './PracticePage'
import { categoryLabel, fetchQuestions, fetchStats, type PracticeSession } from './data'

async function loadHome(userId: string) {
  const client = db()
  const [stats, questions, sessions, answers] = await Promise.all([
    fetchStats(),
    fetchQuestions(),
    client.from('interview_practice_sessions').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(6),
    client.from('interview_practice_answers').select('id, question_id, score, submitted_at').eq('user_id', userId).order('submitted_at', { ascending: false }).limit(20),
  ])
  if (sessions.error) throw sessions.error
  if (answers.error) throw answers.error
  return {
    stats,
    questions,
    sessions: (sessions.data ?? []) as PracticeSession[],
    answers: (answers.data ?? []) as { id: string; question_id: string; score: number; submitted_at: string }[],
  }
}

export function PracticeHome({ onShowBank, onShowHistory }: { onShowBank: () => void; onShowHistory: () => void }) {
  const a = useApplicant()
  const p = usePractice()
  const { data, loading, error, reload } = useAsync(() => loadHome(a.me.id), [p.version])
  const s = data?.stats
  const byId = new Map((data?.questions ?? []).map((q) => [q.id, q]))
  const inProgress = (data?.sessions ?? []).find((x) => x.status === 'in_progress')
  const categories = Object.entries((data?.questions ?? []).reduce<Record<string, number>>((acc, q) => { acc[q.category] = (acc[q.category] ?? 0) + 1; return acc }, {}))
    .sort((x, y) => categoryLabel(x[0]).localeCompare(categoryLabel(y[0])))
  const recentQuestions = [...new Map((data?.answers ?? []).map((ans) => [ans.question_id, ans])).values()].slice(0, 5)
  const bookmarked = (data?.questions ?? []).filter((q) => p.bookmarks.has(q.id)).slice(0, 5)
  const chartData = [...(data?.answers ?? [])].reverse().map((ans, i) => ({ key: ans.id, label: `#${i + 1} · ${new Date(ans.submitted_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`, value: ans.score }))
  const isNew = data && s && s.answers === 0

  return (
    <>
      {!!error && <ErrorBox error={error} onRetry={reload} />}
      {inProgress && (
        <div className="adm-callout adm-resume-banner">
          <PlayCircle size={16} />
          <span>You have an unfinished session ({categoryLabel(inProgress.category)}, question {Math.min(inProgress.current_index + 1, inProgress.question_ids.length)} of {inProgress.question_ids.length}), started {relativeTime(inProgress.started_at)}.</span>
          <button type="button" className="adm-btn adm-btn-sm adm-btn-primary" onClick={() => p.openSession(inProgress.id)}>Resume</button>
        </div>
      )}

      <div className="adm-stats">
        <StatCard label="Practice sessions" value={s?.sessions_total} icon={<Layers size={17} />} hint={s ? `${s.sessions_completed} completed` : undefined} loading={loading && !s} onClick={onShowHistory} />
        <StatCard label="Questions answered" value={s?.answers} icon={<CheckSquare size={17} />} hint={s ? `${s.distinct_questions} different questions` : undefined} loading={loading && !s} />
        <StatCard label="Average coverage" value={s?.average_score != null ? `${Math.round(Number(s.average_score))}%` : '—'} icon={<Target size={17} />} hint="Across all submitted answers" loading={loading && !s} />
        <StatCard label="Best score" value={s?.best_score != null ? `${s.best_score}%` : '—'} icon={<Award size={17} />} loading={loading && !s} />
      </div>

      {isNew ? (
        <Panel>
          <EmptyState icon={<PlayCircle size={22} />} title="Start your first practice session"
            message="Pick a category, answer a few questions in your own words, and see which key ideas you covered. Your progress is saved to your account."
            action={<button type="button" className="adm-btn adm-btn-primary" onClick={() => p.start({})}><PlayCircle size={14} /> Start practicing</button>} />
        </Panel>
      ) : (
        <div className="adm-grid-2 adm-grid-2-wide">
          <Panel title="Your recent scores">
            {chartData.length === 0 ? <p className="adm-muted adm-small">No answers yet.</p> : (
              <>
                <BarChart title="Keyword coverage of your last answers (oldest → newest)" data={chartData} unit="%" summary="average" fixedMax={100} />
                <p className="adm-muted adm-small">Each bar is one submitted answer (last {chartData.length}). Average of these: {Math.round(chartData.reduce((x, y) => x + y.value, 0) / chartData.length)}%.</p>
              </>
            )}
          </Panel>
          <Panel title="Recent sessions" actions={<button type="button" className="adm-link" onClick={onShowHistory}>Full history</button>} flush>
            <ul className="adm-list">
              {(data?.sessions ?? []).map((x) => (
                <li key={x.id}>
                  <button type="button" className="adm-list-btn" onClick={() => (x.status === 'in_progress' ? p.openSession(x.id) : onShowHistory())}>
                    <span className="adm-list-main"><strong>{categoryLabel(x.category)}</strong><span>{formatDateTime(x.started_at)} · {x.questions_completed}/{x.question_ids.length} answered</span></span>
                    {x.status === 'in_progress' ? <Badge tone="amber">In progress</Badge> : <Badge tone="neutral">{x.average_score != null ? `${Math.round(Number(x.average_score))}%` : 'No answers'}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      <Panel title="Categories" actions={<button type="button" className="adm-link" onClick={onShowBank}>Browse all questions</button>}>
        {data && categories.length === 0 ? <p className="adm-muted adm-small">No questions are available yet.</p> : (
          <div className="adm-cat-grid">
            {categories.map(([cat, n]) => {
              const done = (data?.questions ?? []).filter((q) => q.category === cat && p.progress.has(q.id)).length
              return (
                <button key={cat} type="button" className="adm-cat-card" onClick={() => p.start({ category: cat })}>
                  <strong>{categoryLabel(cat)}</strong>
                  <span className="adm-muted adm-small">{n} questions · {done} practised</span>
                  <span className="adm-breakdown-track" aria-hidden="true"><span style={{ width: `${n ? (done / n) * 100 : 0}%` }} /></span>
                </button>
              )
            })}
          </div>
        )}
      </Panel>

      <div className="adm-grid-2">
        <Panel title="Recently practised questions" flush>
          {recentQuestions.length === 0 ? <div className="adm-pad"><p className="adm-muted adm-small">Questions you answer will appear here.</p></div> : (
            <ul className="adm-list">
              {recentQuestions.map((r) => {
                const q = byId.get(r.question_id)
                return (
                  <li key={r.question_id}>
                    <div className="adm-list-btn adm-list-static">
                      <span className="adm-list-main"><strong>{q?.question ?? 'Question no longer available'}</strong><span>Last score {r.score}% · best {p.progress.get(r.question_id)?.best ?? r.score}% · {relativeTime(r.submitted_at)}</span></span>
                      {q && <button type="button" className="adm-btn adm-btn-sm" onClick={() => p.start({ questionIds: [q.id], mode: 'practice' })}><RotateCcw size={13} /> Again</button>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
        <Panel title={<><BookmarkCheck size={15} /> Bookmarked questions</>} actions={bookmarked.length > 0 ? <button type="button" className="adm-link" onClick={() => p.start({ status: 'bookmarked' })}>Practise bookmarks</button> : undefined} flush>
          {bookmarked.length === 0 ? <div className="adm-pad"><p className="adm-muted adm-small">Bookmark questions during practice or in the question bank to find them here.</p></div> : (
            <ul className="adm-list">
              {bookmarked.map((q) => (
                <li key={q.id}>
                  <div className="adm-list-btn adm-list-static">
                    <span className="adm-list-main"><strong>{q.question}</strong><span>{categoryLabel(q.category)}</span></span>
                    <button type="button" className="adm-btn adm-btn-sm" onClick={() => p.start({ questionIds: [q.id], mode: 'practice' })}>Practise</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <p className="adm-muted adm-small adm-footnote">How scores work: each question has weighted key ideas with accepted synonyms. Your score is the weighted share of ideas your answer mentions. Writing more does not raise the score, and repeating a word counts once. Skipped questions are not counted as answered; every submitted attempt counts towards your average.</p>
    </>
  )
}
