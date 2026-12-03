import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight, Atom, BookOpen, Braces, Briefcase, CheckCircle2, CircleDashed, Database, GraduationCap, Info,
  Lightbulb, Megaphone, MessageCircle, RotateCcw, Server, ShieldCheck, Sparkles, Terminal, Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { coverageBand, MAX_ANSWER_LENGTH, scoreAnswer, type ScoreResult } from '../lib/interviewScoring'
import { CATEGORY_LABEL, categoryLabel } from '../lib/practiceCategories'
import { DEMO_QUESTION } from '../lib/practiceDemo'

type CategorySummary = { category: string; total: number; beginner: number; intermediate: number; advanced: number }

const ICONS: Record<string, ReactNode> = {
  hr_behavioral: <Users size={20} />,
  general: <Briefcase size={20} />,
  communication: <MessageCircle size={20} />,
  javascript: <Braces size={20} />,
  react: <Atom size={20} />,
  backend: <Server size={20} />,
  sql: <Database size={20} />,
  python: <Terminal size={20} />,
  marketing: <Megaphone size={20} />,
  graduate: <GraduationCap size={20} />,
}

type Props = {
  /** Open the full Interview Practice (optionally pre-selecting a category). Handles sign-in when needed. */
  onStart: (category?: string) => void
  /** Open the question bank in the practice dashboard. */
  onExplore: () => void
  onRegister: () => void
  onSignIn: () => void
}

/**
 * Landing-page Interview Practice section.
 * - Categories come from the real question bank via the public
 *   public_interview_categories() summary (names + counts only).
 * - The demo runs the same scoreAnswer() used in the applicant dashboard on an
 *   explicitly public sample question. Nothing typed here is saved.
 */
export function PracticeShowcase({ onStart, onExplore, onRegister, onSignIn }: Props) {
  const [cats, setCats] = useState<CategorySummary[] | null>(null)
  const [catsState, setCatsState] = useState<'loading' | 'ok' | 'fallback'>('loading')
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<ScoreResult | null>(null)
  const [demoError, setDemoError] = useState('')
  const answerId = useId()
  const example = scoreAnswer(DEMO_QUESTION.exampleAnswer, DEMO_QUESTION.concepts)

  useEffect(() => {
    let cancelled = false
    if (!supabase) { setCatsState('fallback'); return }
    void supabase.rpc('public_interview_categories').then(({ data, error }) => {
      if (cancelled) return
      if (error || !Array.isArray(data) || data.length === 0) { setCatsState('fallback'); return }
      setCats((data as CategorySummary[]).map((c) => ({ ...c, total: Number(c.total), beginner: Number(c.beginner), intermediate: Number(c.intermediate), advanced: Number(c.advanced) }))
        .sort((x, y) => categoryLabel(x.category).localeCompare(categoryLabel(y.category))))
      setCatsState('ok')
    })
    return () => { cancelled = true }
  }, [])

  const check = (e: FormEvent) => {
    e.preventDefault()
    if (!answer.trim()) { setDemoError('Write an answer first — even one or two sentences is enough to try it.'); setResult(null); return }
    setDemoError('')
    setResult(scoreAnswer(answer, DEMO_QUESTION.concepts))
  }

  const reset = () => { setAnswer(''); setResult(null); setDemoError('') }

  const shown = result ?? example
  const isExample = !result
  const band = coverageBand(shown.score)
  const fallbackCats = Object.keys(CATEGORY_LABEL)
  const totalQuestions = cats?.reduce((s, c) => s + c.total, 0) ?? 0

  return (
    <section className="practice-showcase" id="interview-practice" aria-labelledby="practice-showcase-title">
      <div className="section-wrap">
        <div className="ps-heading">
          <p className="eyebrow"><Sparkles size={15} /> INTERVIEW PRACTICE</p>
          <h2 id="practice-showcase-title">Prepare for your next interview</h2>
          <p>
            Answer real interview questions in your own words and get instant feedback on which key ideas you covered.
            {catsState === 'ok' && totalQuestions > 0 && <> The question bank currently has <strong>{totalQuestions} questions</strong> across {cats?.length} categories, each with a model answer.</>}
          </p>
          <p className="ps-noai"><ShieldCheck size={16} /> No AI involved: answers are compared with each question's expected concepts and synonyms using a transparent keyword-matching score.</p>
          <div className="ps-actions">
            <button type="button" className="button button-dark" onClick={() => onStart()}>Start practicing <ArrowRight size={17} /></button>
            <button type="button" className="button button-outline" onClick={onExplore}><BookOpen size={17} /> Explore questions</button>
          </div>
        </div>

        <ol className="ps-steps" aria-label="How it works">
          <li><span>1</span><div><strong>Pick a category</strong><p>HR, behavioral or technical — beginner to advanced.</p></div></li>
          <li><span>2</span><div><strong>Answer in your words</strong><p>Type your answer as you would say it in an interview.</p></div></li>
          <li><span>3</span><div><strong>See what you covered</strong><p>Get a keyword coverage score, missing ideas, a model answer and tips.</p></div></li>
        </ol>

        <div className="ps-grid">
          {/* -------------------------------------------- categories */}
          <div className="ps-categories">
            <h3>Practice by category</h3>
            {catsState === 'loading' && (
              <div className="ps-cat-grid" aria-busy="true" aria-label="Loading categories">
                {Array.from({ length: 6 }).map((_, i) => <div key={i} className="ps-cat ps-cat-skeleton" />)}
              </div>
            )}
            {catsState === 'ok' && cats && (
              <div className="ps-cat-grid">
                {cats.map((c) => (
                  <button key={c.category} type="button" className="ps-cat" onClick={() => onStart(c.category)} aria-label={`Practise ${categoryLabel(c.category)}, ${c.total} questions`}>
                    <span className="ps-cat-icon" aria-hidden="true">{ICONS[c.category] ?? <Lightbulb size={20} />}</span>
                    <span className="ps-cat-text">
                      <strong>{categoryLabel(c.category)}</strong>
                      <small>{c.total} question{c.total === 1 ? '' : 's'}{c.advanced > 0 ? ' · up to advanced' : c.intermediate > 0 ? ' · up to intermediate' : ' · beginner'}</small>
                    </span>
                    <ArrowRight size={16} className="ps-cat-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            {catsState === 'fallback' && (
              <>
                <div className="ps-cat-grid">
                  {fallbackCats.map((key) => (
                    <button key={key} type="button" className="ps-cat" onClick={() => onStart(key)}>
                      <span className="ps-cat-icon" aria-hidden="true">{ICONS[key] ?? <Lightbulb size={20} />}</span>
                      <span className="ps-cat-text"><strong>{categoryLabel(key)}</strong><small>Sign in to see questions</small></span>
                      <ArrowRight size={16} className="ps-cat-arrow" aria-hidden="true" />
                    </button>
                  ))}
                </div>
                <p className="ps-note">Live question counts aren't available right now. The categories above are the standard Job Lagbe practice areas.</p>
              </>
            )}
          </div>

          {/* -------------------------------------------- public demo */}
          <div className="ps-demo" id="practice-demo">
            <div className="ps-demo-head">
              <span className="ps-demo-tag">Try it now — no account needed</span>
              <span className="ps-demo-tag ps-demo-tag-muted">React · Beginner</span>
            </div>
            <h3>{DEMO_QUESTION.question}</h3>
            <form onSubmit={check} noValidate>
              <label htmlFor={answerId} className="ps-label">Your answer</label>
              <textarea id={answerId} rows={4} value={answer} maxLength={MAX_ANSWER_LENGTH} onChange={(e) => { setAnswer(e.target.value); if (demoError) setDemoError('') }} placeholder="Type how you would answer in an interview…" aria-describedby="ps-demo-privacy" />
              {demoError && <p className="ps-error" role="alert">{demoError}</p>}
              <div className="ps-demo-actions">
                <button type="submit" className="button button-dark button-small">Check answer</button>
                {(result || answer) && <button type="button" className="button button-outline button-small" onClick={reset}><RotateCcw size={15} /> Clear</button>}
              </div>
              <p className="ps-note" id="ps-demo-privacy">Your demo answer stays in this browser — it is not saved or sent anywhere.</p>
            </form>

            <div className="ps-result" aria-live="polite">
              <p className="ps-result-label">{isExample ? <>Example result for the answer: <em>“{DEMO_QUESTION.exampleAnswer}”</em></> : 'Your result'}</p>
              <div className="ps-score">
                <div className={`ps-meter ps-meter-${band.tone}`} role="img" aria-label={`Keyword coverage score ${shown.score} percent`}>
                  <span style={{ width: `${shown.score}%` }} />
                </div>
                <strong>{shown.score}%</strong>
                <span className="ps-score-name">Keyword Coverage Score · {band.label}</span>
              </div>
              <div className="ps-concepts">
                <div>
                  <h4>Ideas covered</h4>
                  {shown.matched.length === 0 ? <p className="ps-note">None of the key ideas were found yet.</p> : (
                    <ul>{shown.matched.map((m) => <li key={m.id} className="is-hit"><CheckCircle2 size={14} aria-hidden="true" /> {m.label}</li>)}</ul>
                  )}
                </div>
                <div>
                  <h4>Ideas to add</h4>
                  {shown.missing.length === 0 ? <p className="ps-note">Every key idea is covered.</p> : (
                    <ul>{shown.missing.map((m) => <li key={m.id} className="is-miss"><CircleDashed size={14} aria-hidden="true" /> {m.label}</li>)}</ul>
                  )}
                </div>
              </div>
              <details className="ps-model" open={!!result}>
                <summary>Model answer</summary>
                <p>{DEMO_QUESTION.sampleAnswer}</p>
              </details>
              <p className="ps-disclaimer"><Info size={14} aria-hidden="true" /> This score only shows whether an answer mentions the expected ideas (including common synonyms). It is not an AI evaluation and doesn't judge accuracy or delivery.</p>
            </div>

            <div className="ps-cta">
              <p><strong>Save your progress and practise every question.</strong> Free applicant account.</p>
              <div>
                <button type="button" className="button button-dark button-small" onClick={onRegister}>Create account</button>
                <button type="button" className="button button-outline button-small" onClick={onSignIn}>Sign in</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
