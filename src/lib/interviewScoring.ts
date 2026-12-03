/**
 * Job Lagbe — Interview practice scoring (no AI).
 *
 * A deterministic KEYWORD COVERAGE score: what share of a question's expected
 * concepts (weighted) appear in the applicant's answer, using configured
 * keywords, synonyms and alternative phrases.
 *
 * It does NOT understand meaning or check facts. A high score means the answer
 * mentions the expected ideas; it is not a measure of correctness or
 * competence. This module has no React, network or database dependencies so it
 * can be unit-tested and later swapped for another evaluation strategy.
 *
 *   score = round( sum(weights of matched concepts) / sum(weights of all concepts) × 100 )
 */

/** One expected idea in an answer. `keywords` holds the main term plus synonyms / alternative phrases. */
export interface ScoringConcept {
  id: string
  label: string
  /** Importance. Missing, non-numeric, non-finite or ≤ 0 values fall back to DEFAULT_WEIGHT. Capped at MAX_WEIGHT. */
  weight?: number | null
  keywords: string[]
}

export interface ConceptResult {
  id: string
  label: string
  weight: number
  matched: boolean
  /** The configured keyword/phrase that matched (normalised), or null. */
  matchedTerm: string | null
}

export interface ScoreResult {
  /** Integer 0–100. */
  score: number
  earnedWeight: number
  totalWeight: number
  matched: ConceptResult[]
  missing: ConceptResult[]
  concepts: ConceptResult[]
  /** Number of words in the normalised answer (informational only — never affects the score). */
  wordCount: number
  strategy: typeof KEYWORD_STRATEGY_ID
}

/**
 * Evaluation strategy interface. The keyword evaluator below is the only
 * implementation today; another evaluator (for example an AI-based one) could
 * implement the same interface later without changing the UI or database code.
 */
export interface AnswerEvaluator {
  id: string
  evaluate(answer: string, concepts: ScoringConcept[]): ScoreResult
}

export const KEYWORD_STRATEGY_ID = 'keyword-coverage-v1' as const
export const DEFAULT_WEIGHT = 1
export const MAX_WEIGHT = 100
export const MAX_ANSWER_LENGTH = 5000

/**
 * Lower-case, strip accents, turn every character except letters, digits,
 * '+' and '#' into a space, and collapse repeated spaces. Applied identically
 * to answers and keywords, so "Node.js", "node-js" and "NODE JS" all become
 * "node js", while "c++" and "c#" survive.
 */
export function normalizeText(input: string | null | undefined): string {
  if (!input) return ''
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sanitizeWeight(weight: unknown): number {
  const n = typeof weight === 'number' ? weight : typeof weight === 'string' && weight.trim() !== '' ? Number(weight) : NaN
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_WEIGHT
  return Math.min(n, MAX_WEIGHT)
}

/**
 * Variants of a normalised phrase that tolerate simple English plurals on the
 * LAST word only ("component" ↔ "components", "class" ↔ "classes").
 * Never produces partial-word matches: "state" does not become "statement".
 */
export function phraseVariants(phrase: string): string[] {
  const words = phrase.split(' ')
  const last = words[words.length - 1]
  const head = words.slice(0, -1)
  const forms = new Set<string>([last])
  if (last.length >= 3 && /[a-z]$/.test(last)) {
    if (last.endsWith('ies') && last.length > 4) forms.add(`${last.slice(0, -3)}y`)
    else if (last.endsWith('es') && /(s|x|z|ch|sh)es$/.test(last)) forms.add(last.slice(0, -2))
    else if (last.endsWith('s') && !last.endsWith('ss')) forms.add(last.slice(0, -1))
    else {
      if (/[^aeiou]y$/.test(last)) forms.add(`${last.slice(0, -1)}ies`)
      else if (/(s|x|z|ch|sh)$/.test(last)) forms.add(`${last}es`)
      else forms.add(`${last}s`)
    }
  }
  return [...forms].map((f) => [...head, f].join(' '))
}

/** True when the normalised phrase appears as whole words in the normalised text. */
export function containsPhrase(normalizedText: string, normalizedPhrase: string): boolean {
  if (!normalizedText || !normalizedPhrase) return false
  return ` ${normalizedText} `.includes(` ${normalizedPhrase} `)
}

/** Score one answer against a question's concepts. Pure and deterministic. */
export function scoreAnswer(answer: string | null | undefined, concepts: ScoringConcept[] | null | undefined): ScoreResult {
  const text = normalizeText((answer ?? '').slice(0, MAX_ANSWER_LENGTH))
  const seen = new Set<string>()
  const results: ConceptResult[] = []

  for (const c of Array.isArray(concepts) ? concepts : []) {
    if (!c || typeof c.id !== 'string' || seen.has(c.id)) continue // each concept counts once
    seen.add(c.id)
    const weight = sanitizeWeight(c.weight)
    let matchedTerm: string | null = null
    if (text) {
      const terms = [...new Set([c.label, ...(Array.isArray(c.keywords) ? c.keywords : [])]
        .filter((k): k is string => typeof k === 'string')
        .map(normalizeText)
        .filter(Boolean))]
      outer: for (const term of terms) {
        for (const variant of phraseVariants(term)) {
          if (containsPhrase(text, variant)) { matchedTerm = term; break outer }
        }
      }
    }
    results.push({ id: c.id, label: c.label, weight, matched: matchedTerm !== null, matchedTerm })
  }

  const totalWeight = results.reduce((s, r) => s + r.weight, 0)
  const earnedWeight = results.reduce((s, r) => s + (r.matched ? r.weight : 0), 0)
  const raw = totalWeight > 0 ? (earnedWeight / totalWeight) * 100 : 0
  const score = Math.max(0, Math.min(100, Math.round(raw)))

  return {
    score,
    earnedWeight,
    totalWeight,
    matched: results.filter((r) => r.matched),
    missing: results.filter((r) => !r.matched),
    concepts: results,
    wordCount: text ? text.split(' ').length : 0,
    strategy: KEYWORD_STRATEGY_ID,
  }
}

export const keywordEvaluator: AnswerEvaluator = { id: KEYWORD_STRATEGY_ID, evaluate: scoreAnswer }

/** Plain-language band for a score (for display only). */
export function coverageBand(score: number): { label: string; tone: 'red' | 'amber' | 'olive' | 'green' } {
  if (score >= 80) return { label: 'Strong coverage', tone: 'green' }
  if (score >= 60) return { label: 'Good coverage', tone: 'olive' }
  if (score >= 35) return { label: 'Partial coverage', tone: 'amber' }
  return { label: 'Low coverage', tone: 'red' }
}
