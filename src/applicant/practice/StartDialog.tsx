import { useEffect, useRef, useState } from 'react'
import { useAsync } from '../../dashboard/hooks'
import { errorMessage } from '../../dashboard/lib'
import { ErrorBox, FilterSelect, Modal } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { usePractice, type StartPreset } from './PracticePage'
import { CATEGORY_LABEL, categoryLabel, createSession, DIFFICULTY_LABEL, fetchQuestions, shuffle, TYPE_LABEL, type PracticeMode } from './data'

/** Choose what to practise, then create a session in the database. */
export function StartDialog({ preset, onClose, onStarted }: { preset: StartPreset; onClose: () => void; onStarted: (id: string) => void }) {
  const a = useApplicant()
  const p = usePractice()
  const [category, setCategory] = useState(preset.category ?? 'all')
  const [difficulty, setDifficulty] = useState(preset.difficulty ?? 'all')
  const [type, setType] = useState(preset.type ?? 'all')
  const [role, setRole] = useState(preset.role ?? 'all')
  const [status, setStatus] = useState<NonNullable<StartPreset['status']>>(preset.status ?? 'all')
  const [count, setCount] = useState('5')
  const [mode, setMode] = useState<PracticeMode>(preset.mode ?? 'practice')
  const [starting, setStarting] = useState(false)
  const started = useRef(false)

  const all = useAsync(() => fetchQuestions(), [])
  const questions = all.data ?? []
  const roles = [...new Set(questions.map((q) => q.job_role).filter(Boolean) as string[])].sort()
  const categories = [...new Set([...questions.map((q) => q.category), ...(preset.category ? [preset.category] : [])])].sort((x, y) => categoryLabel(x).localeCompare(categoryLabel(y)))

  const pool = questions.filter((q) =>
    (category === 'all' || q.category === category) &&
    (difficulty === 'all' || q.difficulty === difficulty) &&
    (type === 'all' || q.question_type === type) &&
    (role === 'all' || q.job_role === role) &&
    (status === 'all' || (status === 'unanswered' ? !p.progress.has(q.id) : status === 'attempted' ? p.progress.has(q.id) : p.bookmarks.has(q.id))))

  const begin = async (ids?: string[]) => {
    if (starting) return
    setStarting(true)
    try {
      await a.ensureApplicant()
      const chosen = ids ?? shuffle(pool.map((q) => q.id)).slice(0, count === 'all' ? 30 : Number(count))
      const id = await createSession(a.me.id, { questionIds: chosen, category, difficulty, type, mode })
      onStarted(id)
    } catch (e) {
      a.toast(`Could not start the session: ${errorMessage(e)}`, 'error')
      setStarting(false)
    }
  }

  // "Practice this question" starts immediately with the given question(s).
  useEffect(() => {
    if (preset.questionIds?.length && !started.current) { started.current = true; void begin(preset.questionIds) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (preset.questionIds?.length) {
    return <Modal open title="Starting practice…" onClose={onClose}><p className="adm-muted">Preparing your question…</p></Modal>
  }

  return (
    <Modal open wide title="Start a practice session" onClose={onClose} footer={<>
      <button type="button" className="adm-btn" onClick={onClose} disabled={starting}>Cancel</button>
      <button type="button" className="adm-btn adm-btn-primary" onClick={() => void begin()} disabled={starting || all.loading || pool.length === 0}>
        {starting ? 'Starting…' : `Start with ${Math.min(pool.length, count === 'all' ? 30 : Number(count))} question${pool.length === 1 ? '' : 's'}`}
      </button>
    </>}>
      {all.error ? <ErrorBox error={all.error} onRetry={all.reload} /> : (
        <>
          <div className="adm-form-grid">
            <FilterSelect label="Category / job area" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All categories' }, ...categories.map((c) => ({ value: c, label: CATEGORY_LABEL[c] ?? categoryLabel(c) }))]} />
            <FilterSelect label="Job role" value={role} onChange={setRole} options={[{ value: 'all', label: 'Any role' }, ...roles.map((r) => ({ value: r, label: r }))]} />
            <FilterSelect label="Difficulty" value={difficulty} onChange={setDifficulty} options={[{ value: 'all', label: 'Any difficulty' }, ...Object.entries(DIFFICULTY_LABEL).map(([value, label]) => ({ value, label }))]} />
            <FilterSelect label="Question type" value={type} onChange={setType} options={[{ value: 'all', label: 'Any type' }, ...Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))]} />
            <FilterSelect label="Which questions" value={status} onChange={(v) => setStatus(v as typeof status)} options={[{ value: 'all', label: 'All questions' }, { value: 'unanswered', label: 'Not answered yet' }, { value: 'attempted', label: 'Answered before' }, { value: 'bookmarked', label: 'Bookmarked' }]} />
            <FilterSelect label="Number of questions" value={count} onChange={setCount} options={[{ value: '3', label: '3' }, { value: '5', label: '5' }, { value: '10', label: '10' }, { value: 'all', label: 'All matching (max 30)' }]} />
          </div>
          <fieldset className="adm-segment-wrap">
            <legend>Mode</legend>
            <div className="adm-segment">
              <label className={mode === 'practice' ? 'is-active' : ''}><input type="radio" name="practice-mode" checked={mode === 'practice'} onChange={() => setMode('practice')} /> Practice</label>
              <label className={mode === 'learning' ? 'is-active' : ''}><input type="radio" name="practice-mode" checked={mode === 'learning'} onChange={() => setMode('learning')} /> Learning</label>
            </div>
          </fieldset>
          <p className="adm-muted adm-small">
            {mode === 'practice'
              ? 'Practice mode: the model answer and key ideas stay hidden until you submit your answer.'
              : 'Learning mode: you can open the model answer and key ideas before you write your own answer.'}
          </p>
          <p className="adm-small" aria-live="polite">{all.loading ? 'Loading questions…' : `${pool.length} question${pool.length === 1 ? '' : 's'} match your choices.`}</p>
          {!all.loading && questions.length === 0 && <p className="adm-callout">The question bank is empty. An administrator needs to run the question seed (INTERVIEW_PRACTICE_SETUP.md).</p>}
        </>
      )}
    </Modal>
  )
}
