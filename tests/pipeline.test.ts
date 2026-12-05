// Unit tests for the shared application pipeline rules.
// Run with:  npm.cmd test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  allowedTargets, canTransition, isDecisionMove, needsInterviewScheduling, PIPELINE_STATUSES, PIPELINE_TRANSITIONS,
  progressSteps,
} from '../src/lib/pipeline.ts'

test('forward and backward moves follow the agreed rules', () => {
  assert.equal(canTransition('submitted', 'reviewed'), true)
  assert.equal(canTransition('reviewed', 'shortlisted'), true)
  assert.equal(canTransition('shortlisted', 'offered'), true)
  assert.equal(canTransition('offered', 'hired'), true)
  assert.equal(canTransition('submitted', 'hired'), false, 'cannot skip straight to hired')
  assert.equal(canTransition('submitted', 'offered'), false, 'cannot skip straight to offer')
  assert.equal(canTransition('rejected', 'hired'), false, 'rejected must be reopened first')
  assert.equal(canTransition('rejected', 'reviewed'), true)
  assert.equal(canTransition('hired', 'hired'), false, 'same status is not a move')
})

test('every stage except hired/rejected can reject', () => {
  for (const s of ['submitted', 'reviewed', 'shortlisted', 'interview', 'offered']) assert.equal(canTransition(s, 'rejected'), true, s)
})

test('legacy or unknown values can only return to Applied or Screening', () => {
  assert.deepEqual(allowedTargets('pending'), ['submitted', 'reviewed'])
  assert.deepEqual(allowedTargets(null), ['submitted', 'reviewed'])
})

test('interview needs a real interview; decisions ask for confirmation', () => {
  assert.equal(needsInterviewScheduling('interview', false), true)
  assert.equal(needsInterviewScheduling('interview', true), false)
  assert.equal(needsInterviewScheduling('offered', false), false)
  assert.equal(isDecisionMove('rejected'), true)
  assert.equal(isDecisionMove('reviewed'), false)
})

test('frontend rules match the SQL migration exactly', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261209_008_application_pipeline.sql', import.meta.url), 'utf8')
  for (const from of PIPELINE_STATUSES) {
    const m = sql.match(new RegExp(`when '${from}'\\s+then p_to in \\(([^)]*)\\)`))
    assert.ok(m, `SQL rule for ${from} not found`)
    const sqlTargets = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]).sort()
    assert.deepEqual(sqlTargets, [...PIPELINE_TRANSITIONS[from]].sort(), `rules differ for ${from}`)
  }
})

test('progress steps for an active application', () => {
  const { steps, rejected } = progressSteps('interview')
  assert.equal(rejected, false)
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'done', 'current', 'upcoming', 'upcoming'])
})

test('progress steps for hired mark everything done', () => {
  assert.ok(progressSteps('hired').steps.every((s) => s.state === 'done'))
})

test('rejected application shows only stages actually reached', () => {
  const { steps, rejected } = progressSteps('rejected', ['submitted', 'reviewed', 'shortlisted', 'rejected'])
  assert.equal(rejected, true)
  assert.deepEqual(steps.map((s) => s.state), ['done', 'done', 'done', 'upcoming', 'upcoming', 'upcoming'])
  assert.deepEqual(progressSteps('rejected').steps.map((s) => s.state)[0], 'done')
})
