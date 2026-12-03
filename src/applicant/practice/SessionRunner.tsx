import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, BookOpen, Flag, RotateCcw, SkipForward, Trophy } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { errorMessage, formatDateTime } from '../../dashboard/lib'
import { Badge, EmptyState, ErrorBox, PageHeader, Panel } from '../../dashboard/ui'
import { MAX_ANSWER_LENGTH } from '../../lib/interviewScoring'
import { useApplicant } from '../context'
import { usePractice } from './PracticePage'
import { AnswerFeedback, ScoreRing, StudyPanel } from './Feedback'
import {
  categoryLabel, clearDraft, DIFFICULTY_LABEL, fetchSession, loadDraft, saveDraft, submitAnswer, TYPE_LABEL, updateSession,
  type PracticeAnswer, type PracticeSession,
} from './data'

export function SessionRunner({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const a = useApplicant()
  const p = usePractice()
  const loaded = useAsync(() => fetchSession(sessionId), [sessionId])
  const [session, setSession] = useState<PracticeSession | null>(null)
  const [answers, setAnswers] = useState<Map<string, PracticeAnswer>>(new Map())
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [study, setStudy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!loaded.data) return
    setSession(loaded.data.session)
    setAnswers(new Map(loaded.data.answers.map((x) => [x.question_id, x])))
  }, [loaded.data])

  const questions = loaded.data?.questions ?? []
  const idx = session ? Math.min(session.current_index, questions.length) : 0
  const question = questions[idx]
  const answer = question ? answers.get(question.id) : undefined
  const finished = !!session && (session.status !== 'in_progress' || idx >= questions.length)

  // Restore / persist the draft for the current question.
  useEffect(() => {
    if (question && !answer) setText(loadDraft(sessionId, question.id))
    setStudy(false)
    setError('')
  }, [sessionId, question?.id, answer])
  useEffect(() => { if (question && !answer) saveDraft(sessionId, question.id, text) }, [text, sessionId, question, answer])

  if (loaded.error) {
    return (
      <>
        <PageHeader title="Practice session" actions={<button type="button" className="adm-btn" onClick={onExit}><ArrowLeft size={14} /> Back</button>} />
        <ErrorBox error={loaded.error} onRetry={loaded.reload} />
      </>
    )
  }
  if (!session || loaded.loading) return <Panel><div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /><span className="adm-skel" /></div></Panel>
  if (questions.length === 0) {
    return <Panel><EmptyState title="These questions are no longer available" message="An administrator may have deactivated them." action={<button type="button" className="adm-btn adm-btn-sm" onClick={onExit}>Back to practice</button>} /></Panel>
  }

  const submit = async () => {
    if (!question || busy) return
    const t = text.trim()
    if (!t) { setError('Write your answer before submitting.'); return }
    if (t.length > MAX_ANSWER_LENGTH) { setError(`Keep your answer under ${MAX_ANSWER_LENGTH.toLocaleString()} characters.`); return }
    setBusy(true)
    setError('')
    try {
      const { answer: saved } = await submitAnswer(session.id, question, t)
      setAnswers((m) => new Map(m).set(question.id, saved))
      clearDraft(session.id, question.id)
      p.refresh()
    } catch (e) {
      setError(errorMessage(e))
    } finally { setBusy(false) }
  }

  const move = async (patch: Partial<Pick<PracticeSession, 'current_index' | 'status' | 'questions_skipped'>>) => {
    if (busy) return
    setBusy(true)
    try {
      const updated = await updateSession(session.id, patch)
      setSession(updated)
      document.querySelector('.adm-main')?.scrollTo({ top: 0 })
    } catch (e) {
      a.toast(`Could not save your progress: ${errorMessage(e)}`, 'error')
    } finally { setBusy(false) }
  }

  const next = () => {
    const last = idx + 1 >= questions.length
    void move(last ? { current_index: questions.length, status: 'completed' } : { current_index: idx + 1 })
  }

  const skip = async () => {
    if (text.trim()) {
      const { confirmed } = await a.confirm({ title: 'Skip this question?', message: 'Your draft answer will not be scored or saved. Skipped questions do not count as answered.', confirmLabel: 'Skip question' })
      if (!confirmed) return
    }
    if (question) clearDraft(session.id, question.id)
    const last = idx + 1 >= questions.length
    void move({ questions_skipped: session.questions_skipped + 1, current_index: last ? questions.length : idx + 1, ...(last ? { status: 'completed' as const } : {}) })
  }

  const endEarly = async () => {
    const { confirmed } = await a.confirm({ title: 'Finish session now?', message: `You answered ${answers.size} of ${questions.length} questions. Unanswered questions will not count as answered.`, confirmLabel: 'Finish session' })
    if (confirmed) void move({ status: 'completed', current_index: questions.length })
  }

  /* ---------------------------------------------------------- summary */
  if (finished) {
    const list = questions.map((q) => ({ q, ans: answers.get(q.id) }))
    const answered = list.filter((x) => x.ans)
    const avg = answered.length ? Math.round(answered.reduce((s, x) => s + (x.ans?.score ?? 0), 0) / answered.length) : null
    return (
      <>
        <PageHeader title="Session summary" description={`${categoryLabel(session.category)} · ${session.difficulty ? DIFFICULTY_LABEL[session.difficulty] : 'Any difficulty'} · ${session.mode === 'learning' ? 'Learning mode' : 'Practice mode'}`}
          actions={<button type="button" className="adm-btn" onClick={onExit}><ArrowLeft size={14} /> Back to practice</button>} />
        <Panel>
          <div className="adm-summary">
            {avg !== null ? <ScoreRing score={avg} size={92} /> : <span className="adm-empty-icon"><Trophy size={22} /></span>}
            <div>
              <strong>{avg !== null ? `Average keyword coverage: ${avg}%` : 'No answers submitted'}</strong>
              <span className="adm-muted adm-small">Answered {answered.length} · Skipped {session.questions_skipped} · {questions.length} questions · Finished {formatDateTime(session.completed_at)}</span>
              <span className="adm-muted adm-small">The average includes only submitted answers.</span>
            </div>
          </div>
        </Panel>
        <Panel title="Question results" flush>
          <ul className="adm-result-list">
            {list.map(({ q, ans }, i) => (
              <li key={q.id}>
                <span className="adm-result-num">{i + 1}</span>
                <div className="adm-result-main">
                  <strong>{q.question}</strong>
                  {ans ? <span className="adm-muted adm-small">Missing: {ans.missing_concepts.length ? ans.missing_concepts.map((m) => m.label).join(', ') : 'nothing — all key ideas covered'}</span> : <span className="adm-muted adm-small">Skipped / not answered</span>}
                </div>
                {ans ? <Badge tone={ans.score >= 80 ? 'green' : ans.score >= 60 ? 'olive' : ans.score >= 35 ? 'amber' : 'red'}>{ans.score}%</Badge> : <Badge>—</Badge>}
                <button type="button" className="adm-btn adm-btn-sm" onClick={() => p.start({ questionIds: [q.id], mode: 'practice' })}><RotateCcw size={13} /> Practise again</button>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="adm-btn-row">
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => p.start({ category: session.category ?? undefined, difficulty: session.difficulty ?? undefined, type: session.question_type ?? undefined })}>Start another session</button>
          <button type="button" className="adm-btn" onClick={onExit}>Done</button>
        </div>
      </>
    )
  }

  /* --------------------------------------------------------- question */
  const bookmarked = p.bookmarks.has(question.id)
  const pct = Math.round((idx / questions.length) * 100)
  return (
    <>
      <PageHeader
        title={`Question ${idx + 1} of ${questions.length}`}
        description={`${categoryLabel(question.category)} · ${session.mode === 'learning' ? 'Learning mode' : 'Practice mode'}`}
        actions={<>
          <button type="button" className="adm-btn" onClick={onExit} title="Your progress is saved — you can resume later"><ArrowLeft size={14} /> Save & exit</button>
          <button type="button" className="adm-btn adm-btn-ghost" onClick={() => void endEarly()} disabled={busy}><Flag size={14} /> Finish now</button>
        </>}
      />
      <div className="adm-progress" role="progressbar" aria-valuenow={idx} aria-valuemin={0} aria-valuemax={questions.length} aria-label={`Question ${idx + 1} of ${questions.length}`}><span style={{ width: `${pct}%` }} /></div>

      <Panel>
        <div className="adm-question-head">
          <div className="adm-inline-badges">
            <Badge tone="olive">{DIFFICULTY_LABEL[question.difficulty]}</Badge>
            <Badge>{TYPE_LABEL[question.question_type]}</Badge>
            {question.job_role && <Badge tone="blue">{question.job_role}</Badge>}
          </div>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" aria-pressed={bookmarked} onClick={() => void p.toggleBookmark(question.id)}>
            {bookmarked ? <><BookmarkCheck size={14} /> Bookmarked</> : <><Bookmark size={14} /> Bookmark</>}
          </button>
        </div>
        <h2 className="adm-question-text" id="practice-question">{question.question}</h2>

        {!answer ? (
          <>
            {session.mode === 'learning' && (
              <div className="adm-btn-row adm-btn-row-tight">
                <button type="button" className="adm-btn adm-btn-sm" aria-expanded={study} onClick={() => setStudy((s) => !s)}><BookOpen size={13} /> {study ? 'Hide model answer' : 'Show model answer & key ideas'}</button>
              </div>
            )}
            {study && <StudyPanel question={question} />}
            <label className="adm-field adm-mt" htmlFor="practice-answer">
              <span>Your answer</span>
              <textarea id="practice-answer" rows={9} value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_ANSWER_LENGTH} aria-describedby="practice-question practice-count" placeholder="Answer as you would in a real interview. Use a specific example where you can." disabled={busy} />
            </label>
            <div className="adm-answer-meta">
              <span id="practice-count" className="adm-muted adm-small">{text.trim() ? text.trim().split(/\s+/).length : 0} words · {text.length.toLocaleString()}/{MAX_ANSWER_LENGTH.toLocaleString()} characters · draft saved on this device</span>
            </div>
            {error && <span className="adm-field-error" role="alert">{error}</span>}
            <div className="adm-btn-row">
              <button type="button" className="adm-btn adm-btn-primary" onClick={() => void submit()} disabled={busy || !text.trim()}>{busy ? 'Scoring…' : 'Submit answer'}</button>
              <button type="button" className="adm-btn" onClick={() => void skip()} disabled={busy}><SkipForward size={14} /> Skip</button>
            </div>
          </>
        ) : (
          <>
            <AnswerFeedback question={question} answer={answer} />
            <div className="adm-btn-row">
              <button type="button" className="adm-btn adm-btn-primary" onClick={next} disabled={busy}>{idx + 1 >= questions.length ? <>Finish session <Flag size={14} /></> : <>Next question <ArrowRight size={14} /></>}</button>
            </div>
          </>
        )}
      </Panel>
    </>
  )
}
