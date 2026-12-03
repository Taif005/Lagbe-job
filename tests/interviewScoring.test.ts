// Unit tests for the keyword-coverage scorer.
// Run with:  npm.cmd test   (uses Node's built-in test runner; no extra packages)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  containsPhrase, DEFAULT_WEIGHT, keywordEvaluator, normalizeText, phraseVariants, sanitizeWeight, scoreAnswer,
  type ScoringConcept,
} from '../src/lib/interviewScoring.ts'

const react: ScoringConcept[] = [
  { id: 'library', label: 'JavaScript library', weight: 2, keywords: ['javascript library', 'js library', 'ui library'] },
  { id: 'ui', label: 'User interfaces', weight: 2, keywords: ['user interface', 'ui', 'front end', 'frontend'] },
  { id: 'components', label: 'Reusable components', weight: 2, keywords: ['reusable component', 'component'] },
  { id: 'state', label: 'State changes and UI updates', weight: 2, keywords: ['state', 're render', 'virtual dom', 'updates the ui'] },
]

test('all concepts matched → 100', () => {
  const r = scoreAnswer('React is a JavaScript library for building user interfaces with reusable components that re-render when state changes.', react)
  assert.equal(r.score, 100)
  assert.equal(r.matched.length, 4)
  assert.equal(r.missing.length, 0)
  assert.equal(r.earnedWeight, 8)
  assert.equal(r.totalWeight, 8)
})

test('no concepts matched → 0 with every concept missing', () => {
  const r = scoreAnswer('I enjoy hiking and reading novels on weekends.', react)
  assert.equal(r.score, 0)
  assert.equal(r.matched.length, 0)
  assert.equal(r.missing.length, 4)
})

test('partial weighted match uses the formula (3 + 2 of 10 → 50)', () => {
  const concepts: ScoringConcept[] = [
    { id: 'a', label: 'alpha', weight: 3, keywords: [] },
    { id: 'b', label: 'beta', weight: 2, keywords: [] },
    { id: 'c', label: 'gamma', weight: 4, keywords: [] },
    { id: 'd', label: 'delta', weight: 1, keywords: [] },
  ]
  const r = scoreAnswer('alpha and beta only', concepts)
  assert.equal(r.earnedWeight, 5)
  assert.equal(r.totalWeight, 10)
  assert.equal(r.score, 50)
  assert.deepEqual(r.missing.map((m) => m.id), ['c', 'd'])
})

test('score rounds to an integer', () => {
  const concepts: ScoringConcept[] = [
    { id: 'a', label: 'alpha', weight: 1, keywords: [] },
    { id: 'b', label: 'beta', weight: 1, keywords: [] },
    { id: 'c', label: 'gamma', weight: 1, keywords: [] },
  ]
  assert.equal(scoreAnswer('alpha', concepts).score, 33)
  assert.equal(scoreAnswer('alpha beta', concepts).score, 67)
})

test('synonyms and alternative phrases match', () => {
  const r = scoreAnswer('It is a JS library used to build the frontend out of pieces called components.', react)
  assert.ok(r.matched.find((m) => m.id === 'library'))
  assert.equal(r.matched.find((m) => m.id === 'ui')?.matchedTerm, 'frontend')
  assert.ok(r.matched.find((m) => m.id === 'components'))
})

test('matching is case-insensitive', () => {
  assert.equal(scoreAnswer('REACT IS A JAVASCRIPT LIBRARY', react).matched[0]?.id, 'library')
  assert.equal(scoreAnswer('react is a javascript library', react).matched[0]?.id, 'library')
})

test('punctuation and whitespace are normalised', () => {
  assert.equal(normalizeText('  Node.js,   REST-API;\n\tand C++ / C#!  '), 'node js rest api and c++ c#')
  const concepts: ScoringConcept[] = [{ id: 'node', label: 'Node.js', weight: 1, keywords: ['node js'] }]
  assert.equal(scoreAnswer('I used NODE-JS!!!', concepts).score, 100)
  assert.equal(scoreAnswer('virtual\n\nDOM', [{ id: 'v', label: 'virtual dom', keywords: [] }]).score, 100)
})

test('word boundaries: "state" does not match "statement" or "estate"', () => {
  const concepts: ScoringConcept[] = [{ id: 'state', label: 'state', weight: 1, keywords: [] }]
  assert.equal(scoreAnswer('I wrote a clear statement about real estate.', concepts).score, 0)
  assert.equal(scoreAnswer('The component keeps local state.', concepts).score, 100)
  assert.equal(containsPhrase('statement', 'state'), false)
})

test('substrings inside other words never match', () => {
  const concepts: ScoringConcept[] = [
    { id: 'ui', label: 'ui', weight: 1, keywords: [] },
    { id: 'sql', label: 'sql', weight: 1, keywords: [] },
    { id: 'api', label: 'api', weight: 1, keywords: [] },
  ]
  const r = scoreAnswer('I built a quick guide on mysql capital rapid builds.', concepts)
  assert.equal(r.score, 0, 'ui ⊂ guide/builds, sql ⊂ mysql, api ⊂ capital/rapid must not count')
})

test('simple plurals on the last word are tolerated', () => {
  assert.deepEqual(phraseVariants('component').sort(), ['component', 'components'])
  assert.deepEqual(phraseVariants('reusable components').sort(), ['reusable component', 'reusable components'])
  assert.ok(phraseVariants('query').includes('queries'))
  assert.ok(phraseVariants('class').includes('classes'))
  assert.equal(scoreAnswer('reusable components', [{ id: 'c', label: 'reusable component', keywords: [] }]).score, 100)
})

test('repeating a keyword does not increase the score', () => {
  const once = scoreAnswer('component', react)
  const many = scoreAnswer('component component component component component', react)
  assert.equal(once.score, many.score)
  assert.equal(many.matched.length, 1)
})

test('length alone never earns points', () => {
  const long = 'I am very motivated and hardworking. '.repeat(200)
  assert.equal(scoreAnswer(long, react).score, 0)
})

test('duplicate concept ids are counted once', () => {
  const dup: ScoringConcept[] = [
    { id: 'x', label: 'alpha', weight: 5, keywords: [] },
    { id: 'x', label: 'alpha again', weight: 5, keywords: [] },
    { id: 'y', label: 'beta', weight: 5, keywords: [] },
  ]
  const r = scoreAnswer('alpha', dup)
  assert.equal(r.totalWeight, 10)
  assert.equal(r.score, 50)
})

test('empty, whitespace-only, null and punctuation-only answers score 0', () => {
  for (const a of ['', '   ', '\n\t', '!!! ... ???', null, undefined]) {
    const r = scoreAnswer(a, react)
    assert.equal(r.score, 0)
    assert.equal(r.matched.length, 0)
    assert.equal(r.wordCount, 0)
  }
})

test('missing or invalid weights fall back to the default weight', () => {
  assert.equal(sanitizeWeight(undefined), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight(null), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight(-3), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight(0), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight(Number.NaN), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight(Infinity), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight('abc'), DEFAULT_WEIGHT)
  assert.equal(sanitizeWeight('3'), 3)
  assert.equal(sanitizeWeight(10_000), 100)
  const concepts = [
    { id: 'a', label: 'alpha', keywords: [] },
    { id: 'b', label: 'beta', weight: Number.NaN, keywords: [] },
  ] as ScoringConcept[]
  const r = scoreAnswer('alpha', concepts)
  assert.equal(r.totalWeight, 2)
  assert.equal(r.score, 50)
})

test('no concepts / invalid concept list → score 0 without throwing', () => {
  assert.equal(scoreAnswer('anything', []).score, 0)
  assert.equal(scoreAnswer('anything', null).score, 0)
  assert.equal(scoreAnswer('anything', [{ id: 1, label: 'x' } as unknown as ScoringConcept]).score, 0)
})

test('identical input gives identical output (deterministic)', () => {
  const a = 'React builds user interfaces from reusable components and re-renders on state change.'
  assert.deepEqual(scoreAnswer(a, react), scoreAnswer(a, react))
  assert.deepEqual(keywordEvaluator.evaluate(a, react), scoreAnswer(a, react))
})

test('answers longer than the limit are truncated before scoring', () => {
  const padding = 'x '.repeat(3000)
  const r = scoreAnswer(`${padding} javascript library`, react)
  assert.equal(r.matched.find((m) => m.id === 'library'), undefined)
})

// ------------------------------------------------ public landing-page demo
import { DEMO_QUESTION } from '../src/lib/practiceDemo.ts'

test('demo: the public sample answer covers every concept (100)', () => {
  assert.equal(scoreAnswer(DEMO_QUESTION.sampleAnswer, DEMO_QUESTION.concepts).score, 100)
})

test('demo: the example partial answer gets partial coverage', () => {
  const r = scoreAnswer(DEMO_QUESTION.exampleAnswer, DEMO_QUESTION.concepts)
  assert.ok(r.score > 0 && r.score < 100, `expected partial, got ${r.score}`)
  assert.deepEqual(r.matched.map((m) => m.id).sort(), ['components', 'library'])
})

test('demo: an empty answer scores 0', () => {
  assert.equal(scoreAnswer('', DEMO_QUESTION.concepts).score, 0)
})
