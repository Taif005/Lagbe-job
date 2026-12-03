import { CheckCircle2, CircleDashed, Info, Lightbulb } from 'lucide-react'
import { coverageBand } from '../../lib/interviewScoring'
import type { PracticeAnswer, PracticeQuestion } from './data'

export function ScoreRing({ score, size = 72 }: { score: number; size?: number }) {
  const band = coverageBand(score)
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  return (
    <div className={`adm-score-ring adm-score-${band.tone}`} style={{ width: size, height: size }} role="img" aria-label={`Keyword coverage score ${score} percent, ${band.label}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="adm-score-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="adm-score-value" strokeDasharray={`${(score / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span>{score}%</span>
    </div>
  )
}

/** Result of one answer: score, matched/missing ideas, model answer, explanation and tips. */
export function AnswerFeedback({ question, answer, showAnswerText = true }: { question: PracticeQuestion; answer: PracticeAnswer; showAnswerText?: boolean }) {
  const band = coverageBand(answer.score)
  const missingIds = new Set(answer.missing_concepts.map((m) => m.id))
  // Tips: the question's predefined tips; when ideas are missing, lead with which ones.
  return (
    <div className="adm-feedback">
      <div className="adm-feedback-score">
        <ScoreRing score={answer.score} />
        <div>
          <strong>Keyword Coverage Score: {answer.score}%</strong>
          <span className={`adm-badge adm-badge-${band.tone}`}>{band.label}</span>
          <span className="adm-muted adm-small">You mentioned {answer.matched_concepts.length} of {answer.matched_concepts.length + answer.missing_concepts.length} key ideas (weighted {Number(answer.earned_weight)} of {Number(answer.total_weight)} points). Attempt #{answer.attempt_number} for this question.</span>
        </div>
      </div>
      <p className="adm-callout adm-small"><Info size={14} /><span>This score only checks whether your answer mentions the expected ideas (including common synonyms). It does not judge meaning, accuracy or delivery, and it is not an AI evaluation.</span></p>

      {showAnswerText && (
        <>
          <h4 className="adm-h4">Your answer</h4>
          <p className="adm-longtext">{answer.answer_text}</p>
        </>
      )}

      <div className="adm-concepts">
        <div>
          <h4 className="adm-h4">Ideas you covered</h4>
          {answer.matched_concepts.length === 0 ? <p className="adm-muted adm-small">None of the key ideas were found.</p> : (
            <ul className="adm-concept-list">{answer.matched_concepts.map((m) => <li key={m.id} className="is-hit"><CheckCircle2 size={14} /> {m.label}{m.term && m.term.toLowerCase() !== m.label.toLowerCase() ? <span className="adm-muted"> — “{m.term}”</span> : null}</li>)}</ul>
          )}
        </div>
        <div>
          <h4 className="adm-h4">Ideas to add</h4>
          {answer.missing_concepts.length === 0 ? <p className="adm-muted adm-small">You covered every key idea.</p> : (
            <ul className="adm-concept-list">{answer.missing_concepts.map((m) => <li key={m.id} className="is-miss"><CircleDashed size={14} /> {m.label}</li>)}</ul>
          )}
        </div>
      </div>

      <h4 className="adm-h4">Model answer</h4>
      <p className="adm-longtext">{question.sample_answer}</p>
      {question.explanation && (<><h4 className="adm-h4">Why this answer works</h4><p className="adm-small">{question.explanation}</p></>)}

      <h4 className="adm-h4"><Lightbulb size={13} className="adm-inline-icon" />Tips to improve</h4>
      <ul className="adm-tips">
        {missingIds.size > 0 && <li>Try adding: {answer.missing_concepts.map((m) => m.label.toLowerCase()).join('; ')}.</li>}
        {question.tips.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  )
}

/** Learning-mode reveal before answering. */
export function StudyPanel({ question }: { question: PracticeQuestion }) {
  return (
    <div className="adm-study">
      <h4 className="adm-h4">Key ideas a strong answer mentions</h4>
      <ul className="adm-concept-list">
        {question.concepts.map((c) => <li key={c.id}><CircleDashed size={14} /> {c.label} <span className="adm-muted adm-small">(weight {c.weight ?? 1})</span></li>)}
      </ul>
      <h4 className="adm-h4">Model answer</h4>
      <p className="adm-longtext">{question.sample_answer}</p>
      {question.explanation && <p className="adm-small adm-muted">{question.explanation}</p>}
    </div>
  )
}
