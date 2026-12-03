/**
 * Remembers what a visitor wanted to practise (category / view) while they
 * sign in or register, so the applicant dashboard can open Interview Practice
 * at the right place afterwards. Stored in sessionStorage (this browser tab
 * only); contains no personal data.
 */
export type PracticeIntent = { category?: string; view?: 'home' | 'bank' }

const KEY = 'joblagbe.practice.intent'
export const PRACTICE_HASH = '#/applicant/practice'

export function setPracticeIntent(intent: PracticeIntent): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(intent)) } catch { /* storage unavailable */ }
}

export function hasPracticeIntent(): boolean {
  try { return sessionStorage.getItem(KEY) !== null } catch { return false }
}

/** Read and clear the saved intent. */
export function takePracticeIntent(): PracticeIntent | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PracticeIntent
    return {
      category: typeof parsed.category === 'string' && /^[a-z0-9_ -]{2,60}$/i.test(parsed.category) ? parsed.category : undefined,
      view: parsed.view === 'bank' ? 'bank' : 'home',
    }
  } catch {
    return null
  }
}

export function clearPracticeIntent(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* ignore */ }
}
