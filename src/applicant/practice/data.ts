import { db } from '../../dashboard/lib'
import { MAX_ANSWER_LENGTH, scoreAnswer, type ScoreResult, type ScoringConcept } from '../../lib/interviewScoring'

/* ---------------------------------------------------------------- types */

export type Difficulty = 'beginner' | 'intermediate' | 'advanced'
export type QuestionType = 'hr' | 'behavioral' | 'technical'
export type PracticeMode = 'practice' | 'learning'

export type PracticeQuestion = {
  id: string
  slug: string
  category: string
  job_role: string | null
  difficulty: Difficulty
  question_type: QuestionType
  question: string
  concepts: ScoringConcept[]
  sample_answer: string
  explanation: string | null
  tips: string[]
  is_active: boolean
}

export type PracticeSession = {
  id: string
  category: string | null
  difficulty: Difficulty | null
  question_type: QuestionType | null
  mode: PracticeMode
  status: 'in_progress' | 'completed' | 'abandoned'
  question_ids: string[]
  current_index: number
  questions_attempted: number
  questions_completed: number
  questions_skipped: number
  average_score: number | null
  started_at: string
  completed_at: string | null
}

export type PracticeAnswer = {
  id: string
  session_id: string
  question_id: string
  answer_text: string
  score: number
  matched_concepts: { id: string; label: string; term?: string | null }[]
  missing_concepts: { id: string; label: string }[]
  earned_weight: number
  total_weight: number
  attempt_number: number
  submitted_at: string
}

export type PracticeStats = {
  sessions_total: number
  sessions_completed: number
  answers: number
  distinct_questions: number
  average_score: number | null
  best_score: number | null
}

/* -------------------------------------------------------------- labels */

export const CATEGORY_LABEL: Record<string, string> = {
  hr_behavioral: 'HR & Behavioral',
  general: 'General interview',
  communication: 'Communication & Problem-solving',
  javascript: 'JavaScript & TypeScript',
  react: 'React & Frontend',
  backend: 'Backend & APIs',
  sql: 'SQL & Databases',
  python: 'Python & Data Analysis',
  marketing: 'Marketing, Sales & Customer Service',
  graduate: 'Fresh Graduate & Entry-level',
}
export const categoryLabel = (c: string | null | undefined) => (c ? CATEGORY_LABEL[c] ?? c.replace(/_/g, ' ') : 'All categories')

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }
export const TYPE_LABEL: Record<QuestionType, string> = { hr: 'HR', behavioral: 'Behavioral', technical: 'Technical' }

/* ------------------------------------------------------------- queries */

const Q_COLUMNS = 'id, slug, category, job_role, difficulty, question_type, question, concepts, sample_answer, explanation, tips, is_active'

export type QuestionFilter = { category?: string; difficulty?: string; type?: string; role?: string }

export async function fetchQuestions(f: QuestionFilter = {}): Promise<PracticeQuestion[]> {
  let q = db().from('interview_questions').select(Q_COLUMNS).eq('is_active', true)
  if (f.category && f.category !== 'all') q = q.eq('category', f.category)
  if (f.difficulty && f.difficulty !== 'all') q = q.eq('difficulty', f.difficulty)
  if (f.type && f.type !== 'all') q = q.eq('question_type', f.type)
  if (f.role && f.role !== 'all') q = q.eq('job_role', f.role)
  const { data, error } = await q.order('category').order('difficulty').order('question').limit(500)
  if (error) throw error
  return (data ?? []) as PracticeQuestion[]
}

export async function fetchQuestionsByIds(ids: string[]): Promise<PracticeQuestion[]> {
  if (!ids.length) return []
  const { data, error } = await db().from('interview_questions').select(Q_COLUMNS).in('id', ids)
  if (error) throw error
  const byId = new Map((data ?? []).map((q) => [q.id as string, q as PracticeQuestion]))
  return ids.map((id) => byId.get(id)).filter(Boolean) as PracticeQuestion[]
}

export async function fetchStats(): Promise<PracticeStats> {
  const { data, error } = await db().rpc('interview_practice_stats')
  if (error) throw error
  return data as PracticeStats
}

/** Best score and attempt count per question for the signed-in user. */
export async function fetchMyQuestionProgress(userId: string): Promise<Map<string, { best: number; attempts: number; last: string }>> {
  const { data, error } = await db().from('interview_practice_answers').select('question_id, score, submitted_at').eq('user_id', userId).order('submitted_at', { ascending: false }).limit(2000)
  if (error) throw error
  const map = new Map<string, { best: number; attempts: number; last: string }>()
  for (const r of data ?? []) {
    const cur = map.get(r.question_id as string)
    if (cur) { cur.best = Math.max(cur.best, r.score as number); cur.attempts++ }
    else map.set(r.question_id as string, { best: r.score as number, attempts: 1, last: r.submitted_at as string })
  }
  return map
}

export async function fetchBookmarks(userId: string): Promise<Set<string>> {
  const { data, error } = await db().from('saved_interview_questions').select('question_id').eq('user_id', userId)
  if (error) throw error
  return new Set((data ?? []).map((r) => r.question_id as string))
}

export async function setBookmark(userId: string, questionId: string, on: boolean): Promise<void> {
  if (on) {
    const { error } = await db().from('saved_interview_questions').insert({ user_id: userId, question_id: questionId })
    if (error && error.code !== '23505') throw error
  } else {
    const { error } = await db().from('saved_interview_questions').delete().eq('user_id', userId).eq('question_id', questionId)
    if (error) throw error
  }
}

/* ------------------------------------------------------------- sessions */

export async function createSession(userId: string, opts: { questionIds: string[]; category?: string | null; difficulty?: string | null; type?: string | null; mode: PracticeMode }): Promise<string> {
  if (!opts.questionIds.length) throw new Error('No questions match these choices.')
  const { data, error } = await db().from('interview_practice_sessions').insert({
    user_id: userId,
    question_ids: opts.questionIds.slice(0, 30),
    category: opts.category && opts.category !== 'all' ? opts.category : null,
    difficulty: opts.difficulty && opts.difficulty !== 'all' ? opts.difficulty : null,
    question_type: opts.type && opts.type !== 'all' ? opts.type : null,
    mode: opts.mode,
  }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function fetchSession(id: string): Promise<{ session: PracticeSession; questions: PracticeQuestion[]; answers: PracticeAnswer[] }> {
  const client = db()
  const { data: session, error } = await client.from('interview_practice_sessions').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!session) throw new Error('This practice session was not found.')
  const s = session as PracticeSession
  const [questions, answers] = await Promise.all([
    fetchQuestionsByIds(s.question_ids),
    client.from('interview_practice_answers').select('*').eq('session_id', id),
  ])
  if (answers.error) throw answers.error
  return { session: s, questions, answers: (answers.data ?? []) as PracticeAnswer[] }
}

export async function updateSession(id: string, patch: Partial<Pick<PracticeSession, 'current_index' | 'status' | 'questions_skipped'>>): Promise<PracticeSession> {
  const { data, error } = await db().from('interview_practice_sessions').update(patch).eq('id', id).select('*').single()
  if (error) throw error
  return data as PracticeSession
}

export async function deleteSession(id: string): Promise<void> {
  const { error } = await db().from('interview_practice_sessions').delete().eq('id', id)
  if (error) throw error
}

/** Score locally (keyword coverage, no AI) and store the attempt. */
export async function submitAnswer(sessionId: string, question: PracticeQuestion, text: string): Promise<{ answer: PracticeAnswer; result: ScoreResult }> {
  const answerText = text.trim()
  if (!answerText) throw new Error('Write an answer before submitting.')
  if (answerText.length > MAX_ANSWER_LENGTH) throw new Error(`Keep your answer under ${MAX_ANSWER_LENGTH.toLocaleString()} characters.`)
  const result = scoreAnswer(answerText, question.concepts)
  const { data, error } = await db().from('interview_practice_answers').insert({
    session_id: sessionId,
    question_id: question.id,
    answer_text: answerText,
    score: result.score,
    matched_concepts: result.matched.map((m) => ({ id: m.id, label: m.label, term: m.matchedTerm })),
    missing_concepts: result.missing.map((m) => ({ id: m.id, label: m.label })),
    details: { strategy: result.strategy, concepts: result.concepts, word_count: result.wordCount },
    earned_weight: result.earnedWeight,
    total_weight: result.totalWeight,
  }).select('*').single()
  if (error) {
    if (error.code === '23505') throw new Error('You already submitted an answer to this question in this session.')
    throw error
  }
  return { answer: data as PracticeAnswer, result }
}

/* ------------------------------------------------------ draft persistence */

const draftKey = (sessionId: string, questionId: string) => `joblagbe.practice.draft.${sessionId}.${questionId}`
export const loadDraft = (s: string, q: string) => { try { return localStorage.getItem(draftKey(s, q)) ?? '' } catch { return '' } }
export const saveDraft = (s: string, q: string, text: string) => { try { if (text) localStorage.setItem(draftKey(s, q), text); else localStorage.removeItem(draftKey(s, q)) } catch { /* ignore */ } }
export const clearDraft = (s: string, q: string) => { try { localStorage.removeItem(draftKey(s, q)) } catch { /* ignore */ } }

/** Fisher–Yates shuffle (used only to vary question order between sessions). */
export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
