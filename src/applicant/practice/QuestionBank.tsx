import { useState } from 'react'
import { BookOpen, Bookmark, BookmarkCheck, PlayCircle } from 'lucide-react'
import { useAsync, useDebounced } from '../../dashboard/hooks'
import { cleanSearch } from '../../dashboard/lib'
import { Badge, EmptyState, ErrorBox, FilterSelect, Panel, SearchBox, Toolbar } from '../../dashboard/ui'
import { usePractice } from './PracticePage'
import { StudyPanel } from './Feedback'
import { CATEGORY_LABEL, categoryLabel, DIFFICULTY_LABEL, fetchQuestions, TYPE_LABEL } from './data'

export function QuestionBank() {
  const p = usePractice()
  const [category, setCategory] = useState('all')
  const [difficulty, setDifficulty] = useState('all')
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [search, setSearch] = useState('')
  const [studyId, setStudyId] = useState<string | null>(null)
  const term = useDebounced(search, 250)
  const { data, loading, error, reload } = useAsync(() => fetchQuestions(), [])

  const cats = [...new Set((data ?? []).map((q) => q.category))].sort((x, y) => categoryLabel(x).localeCompare(categoryLabel(y)))
  const t = cleanSearch(term).toLowerCase()
  const list = (data ?? []).filter((q) =>
    (category === 'all' || q.category === category) &&
    (difficulty === 'all' || q.difficulty === difficulty) &&
    (type === 'all' || q.question_type === type) &&
    (status === 'all' || (status === 'attempted' ? p.progress.has(q.id) : status === 'unanswered' ? !p.progress.has(q.id) : p.bookmarks.has(q.id))) &&
    (!t || q.question.toLowerCase().includes(t) || (q.job_role ?? '').toLowerCase().includes(t)))

  return (
    <Panel flush>
      <Toolbar>
        <SearchBox label="Search questions" value={search} onChange={setSearch} placeholder="Search question text or role…" />
        <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All categories' }, ...cats.map((c) => ({ value: c, label: CATEGORY_LABEL[c] ?? c }))]} />
        <FilterSelect label="Difficulty" value={difficulty} onChange={setDifficulty} options={[{ value: 'all', label: 'Any' }, ...Object.entries(DIFFICULTY_LABEL).map(([value, label]) => ({ value, label }))]} />
        <FilterSelect label="Type" value={type} onChange={setType} options={[{ value: 'all', label: 'Any' }, ...Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }))]} />
        <FilterSelect label="Show" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'unanswered', label: 'Not answered yet' }, { value: 'attempted', label: 'Answered before' }, { value: 'bookmarked', label: 'Bookmarked' }]} />
      </Toolbar>
      {error ? <div className="adm-pad"><ErrorBox error={error} onRetry={reload} /></div> : (
        <ul className={`adm-qbank ${loading ? 'is-loading' : ''}`}>
          {loading && !data && Array.from({ length: 4 }).map((_, i) => <li key={i}><span className="adm-skel" /></li>)}
          {list.map((q) => {
            const prog = p.progress.get(q.id)
            const saved = p.bookmarks.has(q.id)
            return (
              <li key={q.id}>
                <div className="adm-qbank-row">
                  <div className="adm-qbank-main">
                    <strong>{q.question}</strong>
                    <span className="adm-inline-badges">
                      <span className="adm-muted adm-small">{categoryLabel(q.category)}</span>
                      <Badge tone="olive">{DIFFICULTY_LABEL[q.difficulty]}</Badge>
                      <Badge>{TYPE_LABEL[q.question_type]}</Badge>
                      {q.job_role && <Badge tone="blue">{q.job_role}</Badge>}
                      {prog && <Badge tone={prog.best >= 80 ? 'green' : 'amber'}>Best {prog.best}% · {prog.attempts} attempt{prog.attempts === 1 ? '' : 's'}</Badge>}
                    </span>
                  </div>
                  <div className="adm-row-actions">
                    <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" aria-pressed={saved} aria-label={saved ? 'Remove bookmark' : 'Bookmark question'} title={saved ? 'Bookmarked' : 'Bookmark'} onClick={() => void p.toggleBookmark(q.id)}>
                      {saved ? <BookmarkCheck size={16} className="adm-saved-icon" /> : <Bookmark size={16} />}
                    </button>
                    <button type="button" className="adm-btn adm-btn-sm" aria-expanded={studyId === q.id} onClick={() => setStudyId(studyId === q.id ? null : q.id)}><BookOpen size={13} /> <span className="adm-hide-sm">{studyId === q.id ? 'Hide' : 'Study'}</span></button>
                    <button type="button" className="adm-btn adm-btn-sm adm-btn-primary" onClick={() => p.start({ questionIds: [q.id], mode: 'practice' })}><PlayCircle size={13} /> <span className="adm-hide-sm">Practise</span></button>
                  </div>
                </div>
                {studyId === q.id && (
                  <div className="adm-qbank-study">
                    <p className="adm-muted adm-small">Learning view — reading the model answer first is fine for study; use Practise to test yourself without it.</p>
                    <StudyPanel question={q} />
                  </div>
                )}
              </li>
            )
          })}
          {data && list.length === 0 && <EmptyState icon={<BookOpen size={20} />} title={data.length ? 'No questions match these filters' : 'The question bank is empty'} message={data.length ? undefined : 'An administrator needs to load the question seed.'} />}
        </ul>
      )}
      {data && <p className="adm-pad adm-muted adm-small">{list.length} of {data.length} active questions</p>}
    </Panel>
  )
}
