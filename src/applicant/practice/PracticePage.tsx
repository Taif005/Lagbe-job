import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { BookOpen, History, LayoutDashboard, PlayCircle } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { errorMessage, isMissingMigration } from '../../dashboard/lib'
import { ErrorBox, PageHeader } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { fetchBookmarks, fetchMyQuestionProgress, setBookmark, type PracticeMode, type QuestionFilter } from './data'
import { PracticeHome } from './PracticeHome'
import { QuestionBank } from './QuestionBank'
import { PracticeHistory } from './PracticeHistory'
import { SessionRunner } from './SessionRunner'
import { StartDialog } from './StartDialog'
import { takePracticeIntent } from '../../lib/practiceIntent'

type View = 'home' | 'bank' | 'history'

export type StartPreset = QuestionFilter & { mode?: PracticeMode; questionIds?: string[]; status?: 'all' | 'unanswered' | 'attempted' | 'bookmarked' }

type PracticeContextValue = {
  bookmarks: Set<string>
  progress: Map<string, { best: number; attempts: number; last: string }>
  toggleBookmark: (questionId: string) => Promise<void>
  /** Open the start dialog, optionally pre-filled; with questionIds it starts immediately. */
  start: (preset?: StartPreset) => void
  openSession: (id: string) => void
  refresh: () => void
  version: number
}

const PracticeContext = createContext<PracticeContextValue | null>(null)
export function usePractice(): PracticeContextValue {
  const ctx = useContext(PracticeContext)
  if (!ctx) throw new Error('usePractice must be used inside PracticePage.')
  return ctx
}

const ACTIVE_KEY = 'joblagbe.practice.activeSession'

export function PracticePage() {
  const a = useApplicant()
  const [view, setView] = useState<View>('home')
  const [sessionId, setSessionId] = useState<string | null>(() => { try { return localStorage.getItem(ACTIVE_KEY) } catch { return null } })
  const [preset, setPreset] = useState<StartPreset | null>(null)
  const [version, setVersion] = useState(0)
  const [bookmarks, setBookmarks] = useState<Set<string>>(new Set())

  // Arrived from the landing page ("Start practicing" / a category / "Explore questions")?
  useEffect(() => {
    const intent = takePracticeIntent()
    if (!intent) return
    if (intent.view === 'bank') setView('bank')
    if (intent.category) setPreset({ category: intent.category })
    else if (intent.view !== 'bank' && !sessionId) setPreset({})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shared = useAsync(async () => {
    const [b, p] = await Promise.all([fetchBookmarks(a.me.id), fetchMyQuestionProgress(a.me.id)])
    return { bookmarks: b, progress: p }
  }, [version])

  useEffect(() => { if (shared.data) setBookmarks(shared.data.bookmarks) }, [shared.data])

  const openSession = useCallback((id: string) => {
    setSessionId(id)
    try { localStorage.setItem(ACTIVE_KEY, id) } catch { /* ignore */ }
    document.querySelector('.adm-main')?.scrollTo({ top: 0 })
  }, [])

  const closeSession = () => {
    setSessionId(null)
    try { localStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
    setVersion((v) => v + 1)
  }

  const toggleBookmark = useCallback(async (questionId: string) => {
    const on = !bookmarks.has(questionId)
    setBookmarks((cur) => { const n = new Set(cur); if (on) n.add(questionId); else n.delete(questionId); return n })
    try {
      await setBookmark(a.me.id, questionId, on)
    } catch (e) {
      setBookmarks((cur) => { const n = new Set(cur); if (on) n.delete(questionId); else n.add(questionId); return n })
      a.toast(`Could not update bookmark: ${errorMessage(e)}`, 'error')
    }
  }, [bookmarks, a])

  const ctx: PracticeContextValue = {
    bookmarks,
    progress: shared.data?.progress ?? new Map(),
    toggleBookmark,
    start: (p) => setPreset(p ?? {}),
    openSession,
    refresh: () => setVersion((v) => v + 1),
    version,
  }

  if (shared.error && isMissingMigration(shared.error)) {
    return (
      <>
        <PageHeader title="Interview practice" />
        <ErrorBox error={shared.error} onRetry={shared.reload} />
        <p className="adm-muted adm-small">Interview practice needs migration 005 and the question bank seed. See INTERVIEW_PRACTICE_SETUP.md.</p>
      </>
    )
  }

  return (
    <PracticeContext.Provider value={ctx}>
      {sessionId ? (
        <SessionRunner key={sessionId} sessionId={sessionId} onExit={closeSession} />
      ) : (
        <>
          <PageHeader
            title="Interview practice"
            description="Practise with real interview questions and get an instant Keyword Coverage Score. No AI is used — your answer is compared with the key ideas a strong answer usually mentions."
            actions={<button type="button" className="adm-btn adm-btn-primary" onClick={() => setPreset({})}><PlayCircle size={15} /> Start practicing</button>}
          />
          <div className="adm-tabs adm-tabs-page" role="tablist" aria-label="Interview practice sections">
            <button type="button" role="tab" aria-selected={view === 'home'} className={view === 'home' ? 'is-active' : ''} onClick={() => setView('home')}><LayoutDashboard size={14} className="adm-inline-icon" />Overview</button>
            <button type="button" role="tab" aria-selected={view === 'bank'} className={view === 'bank' ? 'is-active' : ''} onClick={() => setView('bank')}><BookOpen size={14} className="adm-inline-icon" />Question bank</button>
            <button type="button" role="tab" aria-selected={view === 'history'} className={view === 'history' ? 'is-active' : ''} onClick={() => setView('history')}><History size={14} className="adm-inline-icon" />History</button>
          </div>
          {!!shared.error && <ErrorBox error={shared.error} onRetry={shared.reload} />}
          {view === 'home' && <PracticeHome onShowBank={() => setView('bank')} onShowHistory={() => setView('history')} />}
          {view === 'bank' && <QuestionBank />}
          {view === 'history' && <PracticeHistory />}
        </>
      )}
      {preset && <StartDialog preset={preset} onClose={() => setPreset(null)} onStarted={(id) => { setPreset(null); openSession(id) }} />}
    </PracticeContext.Provider>
  )
}
