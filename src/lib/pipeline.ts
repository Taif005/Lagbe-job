// Shared application pipeline: stages, labels and permitted moves.
//
// Database values are the source of truth (applications.status). This file
// only maps them to the stage names shown in every dashboard and mirrors the
// server's permitted moves so the UI can hide impossible options. The server
// (jl_status_transition_allowed in
// supabase/migrations/20261209_008_application_pipeline.sql) still decides —
// keep the two lists identical. tests/pipeline.test.ts checks this file.

export const PIPELINE_STATUSES = ['submitted', 'reviewed', 'shortlisted', 'interview', 'offered', 'hired', 'rejected'] as const
export type PipelineStatus = (typeof PIPELINE_STATUSES)[number]

/** Forward stages in order (Rejected is terminal and shown separately). */
export const PIPELINE_STAGES = ['submitted', 'reviewed', 'shortlisted', 'interview', 'offered', 'hired'] as const satisfies readonly PipelineStatus[]

export const STAGE_LABEL: Record<PipelineStatus, string> = {
  submitted: 'Applied',
  reviewed: 'Screening',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offered: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
}

export const PIPELINE_TRANSITIONS: Record<PipelineStatus, readonly PipelineStatus[]> = {
  submitted: ['reviewed', 'shortlisted', 'interview', 'rejected'],
  reviewed: ['submitted', 'shortlisted', 'interview', 'rejected'],
  shortlisted: ['reviewed', 'interview', 'offered', 'hired', 'rejected'],
  interview: ['shortlisted', 'offered', 'hired', 'rejected'],
  offered: ['shortlisted', 'interview', 'hired', 'rejected'],
  hired: ['offered', 'reviewed'],
  rejected: ['reviewed'],
}

export function isPipelineStatus(s: unknown): s is PipelineStatus {
  return typeof s === 'string' && (PIPELINE_STATUSES as readonly string[]).includes(s)
}

/** Can a recruiter move an application from `from` to `to`? (Unknown/legacy values may return to Applied/Screening.) */
export function canTransition(from: string | null | undefined, to: string): boolean {
  if (from === to) return false
  if (!isPipelineStatus(from)) return to === 'submitted' || to === 'reviewed'
  return (PIPELINE_TRANSITIONS[from] as readonly string[]).includes(to)
}

export function allowedTargets(from: string | null | undefined): PipelineStatus[] {
  return PIPELINE_STATUSES.filter((s) => canTransition(from, s))
}

/**
 * Moving into "interview" needs a real interview. If none is scheduled or
 * completed yet, the UI opens the scheduling form instead of changing status.
 */
export function needsInterviewScheduling(to: string, hasInterview: boolean): boolean {
  return to === 'interview' && !hasInterview
}

/** Moves that deserve a confirmation because the applicant is notified of a decision. */
export function isDecisionMove(to: string): boolean {
  return to === 'offered' || to === 'hired' || to === 'rejected'
}

export type TimelineStep = { status: PipelineStatus; label: string; state: 'done' | 'current' | 'upcoming' }

/**
 * Steps for the applicant's progress tracker. Rejected applications show the
 * stages that were actually reached (from recorded history) and then stop.
 * `reached` is the set of statuses found in the application's history.
 */
export function progressSteps(status: string | null | undefined, reached: Iterable<string> = []): {
  steps: TimelineStep[]
  rejected: boolean
  unknown: boolean
} {
  const rejected = status === 'rejected'
  const known = isPipelineStatus(status)
  let currentIndex: number
  if (rejected) {
    const seen = new Set(reached)
    currentIndex = -1
    PIPELINE_STAGES.forEach((s, i) => {
      if (seen.has(s)) currentIndex = Math.max(currentIndex, i)
    })
    currentIndex = Math.max(currentIndex, 0) // they at least applied
  } else {
    currentIndex = known ? (PIPELINE_STAGES as readonly string[]).indexOf(status as string) : 0
  }
  const steps = PIPELINE_STAGES.map<TimelineStep>((s, i) => ({
    status: s,
    label: STAGE_LABEL[s],
    state: i < currentIndex ? 'done' : i === currentIndex ? (rejected ? 'done' : s === 'hired' ? 'done' : 'current') : 'upcoming',
  }))
  return { steps, rejected, unknown: !known && !!status }
}
