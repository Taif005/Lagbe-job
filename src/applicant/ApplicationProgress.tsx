import { Check, XCircle } from 'lucide-react'
import { progressSteps } from '../lib/pipeline'

/* Read-only progress tracker for applicants: Applied → Screening →
 * Shortlisted → Interview → Offer → Hired. Rejected is a separate end state;
 * the steps it reached come from the recorded history. */

export function ApplicationProgress({ status, reached = [] }: { status: string; reached?: string[] }) {
  const { steps, rejected, unknown } = progressSteps(status, reached)
  const current = steps.find((s) => s.state === 'current')
  return (
    <div className="adm-stepper-wrap">
      <ol className={`adm-stepper ${rejected ? 'is-rejected' : ''}`} aria-label="Application progress">
        {steps.map((s) => (
          <li key={s.status} className={`is-${s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className="adm-stepper-dot" aria-hidden="true">{s.state === 'done' && <Check size={12} strokeWidth={3} />}</span>
            <span className="adm-stepper-label">{s.label}</span>
            <span className="adm-sr-only">{s.state === 'done' ? '(completed)' : s.state === 'current' ? '(current stage)' : '(not reached)'}</span>
          </li>
        ))}
      </ol>
      {rejected && <p className="adm-stepper-end"><XCircle size={14} /> Not selected — this application has closed.</p>}
      {unknown && <p className="adm-muted adm-small">Current status: “{status}”.</p>}
      {!rejected && !unknown && current && <span className="adm-sr-only">Current stage: {current.label}</span>}
    </div>
  )
}

/** Compact bar for list rows. */
export function ApplicationProgressMini({ status }: { status: string }) {
  const { steps, rejected } = progressSteps(status, status === 'rejected' ? [] : undefined)
  if (rejected) return null
  const reachedCount = steps.filter((s) => s.state !== 'upcoming').length
  return (
    <span className="adm-stepper-mini" role="img" aria-label={`Stage ${reachedCount} of ${steps.length}`}>
      {steps.map((s) => <span key={s.status} className={`is-${s.state}`} />)}
    </span>
  )
}
