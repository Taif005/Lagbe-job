import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Bell, Bookmark, Briefcase, CalendarClock, ChevronsLeft, ChevronsRight, ClipboardList, FileText, HelpCircle, Home,
  LayoutDashboard, Loader2, LogOut, Menu, Search, Settings, ShieldAlert, UserCircle, X, MessagesSquare, Inbox,
} from 'lucide-react'
import { db, errorMessage, loadPrefs, savePrefs, type DashboardPrefs } from '../dashboard/lib'
import { useFeedback } from '../dashboard/Feedback'
import { Avatar } from '../dashboard/ui'
import '../dashboard/dashboard.css'
import { ApplicantContext, type ApplicantContextValue } from './context'
import type { ApplicantParams, ApplicantProfile, ApplicantSection, MyApplication, PublicJob } from './types'
import { JobDetail } from './JobDetail'
import { ApplyDialog } from './ApplyDialog'
import { ApplicationDetail } from './ApplicationDetail'
import { OverviewPage } from './pages/OverviewPage'
import { BrowseJobsPage } from './pages/BrowseJobsPage'
import { ApplicationsPage } from './pages/ApplicationsPage'
import { SavedJobsPage } from './pages/SavedJobsPage'
import { ResumesPage } from './pages/ResumesPage'
import { InterviewsPage } from './pages/InterviewsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { ProfilePage } from './pages/ProfilePage'
import { SettingsPage } from './pages/SettingsPage'
import { HelpPage } from './pages/HelpPage'
import { PracticePage } from './practice/PracticePage'
import { MySupportMessages } from '../dashboard/MySupportMessages'

type Props = {
  onLoginRequired: () => void
  onSignedOut: () => void
  onExit: () => void
  /** Job to open immediately (e.g. "Apply" clicked on the public home page). */
  initialJobId?: string | null
}

type Guard =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ok'; me: ApplicantProfile; email: string | null }

const LOGIN = '__login__'
const PREFS_KEY = 'joblagbe.applicant.prefs'
const HASH = '#/applicant'

const NAV: { id: ApplicantSection; label: string; icon: ReactNode; group: 'main' | 'track' | 'prepare' | 'account' }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={17} />, group: 'main' },
  { id: 'jobs', label: 'Browse jobs', icon: <Search size={17} />, group: 'main' },
  { id: 'applications', label: 'My applications', icon: <ClipboardList size={17} />, group: 'track' },
  { id: 'saved', label: 'Saved jobs', icon: <Bookmark size={17} />, group: 'track' },
  { id: 'resumes', label: 'My resumes', icon: <FileText size={17} />, group: 'track' },
  { id: 'interviews', label: 'Interviews', icon: <CalendarClock size={17} />, group: 'track' },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={17} />, group: 'track' },
  { id: 'practice', label: 'Interview practice', icon: <MessagesSquare size={17} />, group: 'prepare' },
  { id: 'profile', label: 'My profile', icon: <UserCircle size={17} />, group: 'account' },
  { id: 'settings', label: 'Account settings', icon: <Settings size={17} />, group: 'account' },
  { id: 'messages', label: 'My messages', icon: <Inbox size={17} />, group: 'account' },
  { id: 'help', label: 'Help & support', icon: <HelpCircle size={17} />, group: 'account' },
]
const GROUP_LABEL = { main: '', track: 'My job search', prepare: 'Prepare', account: 'Account' } as const
const SECTIONS = new Set<ApplicantSection>(NAV.map((n) => n.id))

function sectionFromHash(): ApplicantSection {
  const m = window.location.hash.match(/^#\/applicant\/?([a-z-]*)/)
  const s = (m?.[1] || 'overview') as ApplicantSection
  return SECTIONS.has(s) ? s : 'overview'
}

export default function ApplicantApp({ onLoginRequired, onSignedOut, onExit, initialJobId }: Props) {
  const [guard, setGuard] = useState<Guard>({ status: 'loading' })
  const [section, setSection] = useState<ApplicantSection>(sectionFromHash)
  const [params, setParams] = useState<ApplicantParams>({})
  const [prefs, setPrefsState] = useState<DashboardPrefs>(() => loadPrefs(PREFS_KEY))
  const [mobileNav, setMobileNav] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [jobId, setJobId] = useState<string | null>(initialJobId ?? null)
  const [applicationId, setApplicationId] = useState<string | null>(null)
  const [applyJob, setApplyJob] = useState<Pick<PublicJob, 'id' | 'title' | 'company'> | null>(null)
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [applied, setApplied] = useState<Map<string, MyApplication>>(new Map())
  const [savingId, setSavingId] = useState<string | null>(null)
  const [unread, setUnread] = useState<number | null>(null)
  const [unreadTick, setUnreadTick] = useState(0)
  const { toast, confirm, element: feedback } = useFeedback()
  const callbacks = useRef({ onLoginRequired, onExit })
  callbacks.current = { onLoginRequired, onExit }

  /* --------------------------------------------------------------- guard */
  const verify = useCallback(async (): Promise<Guard> => {
    const client = db()
    const { data: { user }, error } = await client.auth.getUser()
    if (error || !user) return { status: 'forbidden', message: LOGIN }
    const { data: profile, error: pErr } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle()
    if (pErr) return { status: 'error', message: errorMessage(pErr) }
    if (!profile || profile.role !== 'employee') return { status: 'forbidden', message: 'This area is for applicant (job seeker) accounts.' }
    if (profile.is_suspended) return { status: 'forbidden', message: 'This account is suspended. Please contact support through the Contact Us page.' }
    return { status: 'ok', me: profile as ApplicantProfile, email: user.email ?? null }
  }, [])

  useEffect(() => {
    let cancelled = false
    verify()
      .then((g) => {
        if (cancelled) return
        if (g.status === 'forbidden' && g.message === LOGIN) { callbacks.current.onLoginRequired(); return }
        setGuard(g)
      })
      .catch((e: unknown) => { if (!cancelled) setGuard({ status: 'error', message: errorMessage(e) }) })
    const { data: sub } = db().auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') callbacks.current.onLoginRequired() })
    return () => { cancelled = true; sub.subscription.unsubscribe() }
  }, [verify])

  const ensureApplicant = useCallback(async () => {
    const g = await verify()
    if (g.status !== 'ok') {
      setGuard(g.status === 'forbidden' && g.message === LOGIN ? { status: 'forbidden', message: 'Your session has expired. Please sign in again.' } : g)
      throw new Error('Your applicant session could not be confirmed.')
    }
  }, [verify])

  const refreshMe = useCallback(async () => { const g = await verify(); if (g.status === 'ok') setGuard(g) }, [verify])

  /* ------------------------------------------------------------- routing */
  useEffect(() => {
    if (!window.location.hash.startsWith(HASH)) window.history.replaceState(null, '', `${HASH}/${section}`)
    const onHash = () => {
      if (!window.location.hash.startsWith(HASH)) { callbacks.current.onExit(); return }
      setSection(sectionFromHash())
      setParams({})
      setJobId(null)
      setApplicationId(null)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const navigate = useCallback((next: ApplicantSection, nextParams: ApplicantParams = {}) => {
    setParams(nextParams)
    setSection(next)
    setJobId(null)
    setApplicationId(null)
    setMobileNav(false)
    if (window.location.hash !== `${HASH}/${next}`) window.history.pushState(null, '', `${HASH}/${next}`)
    document.querySelector('.adm-main')?.scrollTo({ top: 0 })
  }, [])

  const setPrefs = useCallback((next: DashboardPrefs) => { setPrefsState(next); savePrefs(PREFS_KEY, next) }, [])
  const notifyChanged = useCallback(() => setRefreshKey((k) => k + 1), [])

  /* ------------------------------------ saved + applied jobs (from the DB) */
  const meId = guard.status === 'ok' ? guard.me.id : null
  useEffect(() => {
    if (!meId) return
    let cancelled = false
    const client = db()
    void Promise.all([
      client.from('saved_jobs').select('job_id').eq('employee_id', meId),
      client.from('applications').select('id, job_id, status, applied_at').eq('employee_id', meId),
      client.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', meId).is('read_at', null),
    ]).then(([s, a, n]) => {
      if (cancelled) return
      if (!s.error) setSavedIds(new Set((s.data ?? []).map((r) => r.job_id as string)))
      if (!a.error) setApplied(new Map((a.data ?? []).map((r) => [r.job_id as string, { id: r.id as string, status: r.status as string, applied_at: r.applied_at as string }])))
      setUnread(n.error ? null : n.count ?? 0)
    })
    return () => { cancelled = true }
  }, [meId, refreshKey, unreadTick])

  /* ------------------------- live notifications (Supabase Realtime + focus)
   * RLS on public.notifications means this channel only ever receives the
   * signed-in applicant's own rows (migration 009 enables Realtime for the
   * table). If Realtime is unavailable, the unread count still refreshes when
   * the tab regains focus, and everything is stored in the database, so it is
   * there after a reload or a later login. */
  useEffect(() => {
    if (!meId) return
    const client = db()
    const channel = client
      .channel(`applicant-notifications-${meId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${meId}` }, (payload) => {
        const msg = String((payload.new as { message?: string | null }).message ?? 'You have a new notification.')
        toast(msg.length > 160 ? `${msg.slice(0, 157)}…` : msg, 'info')
        notifyChanged()
      })
      .subscribe()
    const onVisible = () => { if (document.visibilityState === 'visible') setUnreadTick((t) => t + 1) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      void client.removeChannel(channel)
    }
  }, [meId, toast, notifyChanged])

  const toggleSave = useCallback(async (id: string) => {
    if (!meId || savingId) return
    setSavingId(id)
    const was = savedIds.has(id)
    try {
      const client = db()
      if (was) {
        const { error } = await client.from('saved_jobs').delete().eq('employee_id', meId).eq('job_id', id)
        if (error) throw error
      } else {
        const { error } = await client.from('saved_jobs').insert({ employee_id: meId, job_id: id })
        if (error && error.code !== '23505') throw error
      }
      setSavedIds((cur) => { const next = new Set(cur); if (was) next.delete(id); else next.add(id); return next })
      toast(was ? 'Removed from saved jobs.' : 'Job saved.', 'success')
      setRefreshKey((k) => k + 1)
    } catch (e) {
      toast(`Could not update saved jobs: ${errorMessage(e)}`, 'error')
    } finally { setSavingId(null) }
  }, [meId, savingId, savedIds, toast])

  const signOut = async () => {
    const { error } = await db().auth.signOut()
    if (error) { toast(error.message, 'error'); return }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    onSignedOut()
  }

  const ctx = useMemo<ApplicantContextValue | null>(() => guard.status !== 'ok' ? null : ({
    me: guard.me,
    myEmail: guard.email,
    prefs, setPrefs, navigate,
    openJob: (id: string) => { setApplicationId(null); setJobId(id) },
    openApplication: (id: string) => { setJobId(null); setApplicationId(id) },
    startApply: (job) => setApplyJob(job),
    savedIds, applied, toggleSave, savingId,
    refreshKey, notifyChanged, toast, confirm, ensureApplicant, refreshMe,
  }), [guard, prefs, setPrefs, navigate, savedIds, applied, toggleSave, savingId, refreshKey, notifyChanged, toast, confirm, ensureApplicant, refreshMe])

  if (guard.status === 'loading') return <div className="adm adm-center"><Loader2 className="adm-spin" size={26} /><p>Loading your dashboard…</p></div>
  if (guard.status !== 'ok') {
    return (
      <div className="adm adm-center">
        <div className="adm-gate">
          <span className="adm-gate-icon"><ShieldAlert size={26} /></span>
          <h1>{guard.status === 'error' ? 'Could not verify access' : 'Access denied'}</h1>
          <p>{guard.message}</p>
          <div className="adm-gate-actions">
            <button type="button" className="adm-btn adm-btn-primary" onClick={onExit}><Home size={15} /> Back to Job Lagbe</button>
            <button type="button" className="adm-btn" onClick={() => void signOut()}><LogOut size={15} /> Sign out</button>
          </div>
        </div>
      </div>
    )
  }
  if (!ctx) return null

  const current = NAV.find((n) => n.id === section)
  const collapsed = prefs.sidebarCollapsed
  const pageKey = `${section}-${JSON.stringify(params)}`
  const page = (() => {
    switch (section) {
      case 'overview': return <OverviewPage />
      case 'jobs': return <BrowseJobsPage key={pageKey} initialSearch={params.search} />
      case 'applications': return <ApplicationsPage />
      case 'saved': return <SavedJobsPage />
      case 'resumes': return <ResumesPage />
      case 'interviews': return <InterviewsPage />
      case 'notifications': return <NotificationsPage />
      case 'profile': return <ProfilePage />
      case 'settings': return <SettingsPage onSignOut={() => void signOut()} />
      case 'help': return <HelpPage />
      case 'practice': return <PracticePage />
      case 'messages': return <MySupportMessages userId={ctx.me.id} userName={ctx.me.full_name} userEmail={ctx.myEmail} toast={ctx.toast} />
    }
  })()

  return (
    <ApplicantContext.Provider value={ctx}>
      <div className={`adm adm-shell ${collapsed ? 'is-collapsed' : ''}`}>
        <a href="#app-main" className="adm-skip" onClick={(e) => { e.preventDefault(); document.getElementById('app-main')?.focus() }}>Skip to content</a>
        {mobileNav && <div className="adm-scrim" onClick={() => setMobileNav(false)} aria-hidden="true" />}
        <aside className={`adm-sidebar ${mobileNav ? 'is-open' : ''}`} aria-label="Applicant navigation">
          <div className="adm-brand">
            <span className="adm-brand-mark"><Briefcase size={17} /></span>
            <span className="adm-brand-text">Job<span>Lagbe</span></span>
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-only-mobile" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
          </div>
          <nav className="adm-nav">
            {(['main', 'track', 'prepare', 'account'] as const).map((group) => (
              <div key={group} className="adm-nav-group">
                {GROUP_LABEL[group] && <p className="adm-nav-label">{GROUP_LABEL[group]}</p>}
                {NAV.filter((n) => n.group === group).map((n) => (
                  <button key={n.id} type="button" className={`adm-nav-item ${section === n.id ? 'is-active' : ''}`} aria-current={section === n.id ? 'page' : undefined} onClick={() => navigate(n.id)} title={collapsed ? n.label : undefined}>
                    {n.icon}<span className="adm-nav-text">{n.label}</span>
                    {n.id === 'notifications' && !!unread && <span className="adm-nav-count">{unread}</span>}
                    {n.id === 'saved' && savedIds.size > 0 && <span className="adm-nav-count adm-nav-count-muted">{savedIds.size}</span>}
                  </button>
                ))}
              </div>
            ))}
            <div className="adm-nav-group">
              <button type="button" className="adm-nav-item" onClick={() => void signOut()} title={collapsed ? 'Log out' : undefined}><LogOut size={17} /><span className="adm-nav-text">Log out</span></button>
            </div>
          </nav>
          <button type="button" className="adm-collapse adm-only-desktop" onClick={() => setPrefs({ ...prefs, sidebarCollapsed: !collapsed })} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> <span>Collapse</span></>}
          </button>
        </aside>

        <div className="adm-body">
          <header className="adm-topbar">
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-only-mobile" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={19} /></button>
            <nav className="adm-crumbs" aria-label="Breadcrumb">
              <button type="button" onClick={() => navigate('overview')}>Dashboard</button>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{current?.label}</span>
            </nav>
            <div className="adm-topbar-right">
              <button type="button" className="adm-btn adm-btn-primary adm-btn-sm adm-hide-sm" onClick={() => navigate('jobs')}><Search size={14} /> Find jobs</button>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-bell" onClick={() => navigate('notifications')} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell size={18} />{!!unread && <span className="adm-bell-dot">{unread > 99 ? '99+' : unread}</span>}
              </button>
              <div className="adm-account">
                <button type="button" className="adm-account-btn" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="menu">
                  <Avatar name={ctx.me.full_name} url={ctx.me.profile_photo_url} size={30} />
                  <span className="adm-account-name">{ctx.me.full_name || 'My account'}</span>
                </button>
                {menuOpen && (
                  <>
                    <div className="adm-menu-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                    <div className="adm-menu" role="menu">
                      <div className="adm-menu-head"><strong>{ctx.me.full_name || 'Job seeker'}</strong><span>{ctx.myEmail}</span></div>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('profile') }}><UserCircle size={15} /> My profile</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('settings') }}><Settings size={15} /> Account settings</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onExit() }}><Home size={15} /> Job Lagbe home</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void signOut() }}><LogOut size={15} /> Log out</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>
          <main id="app-main" className="adm-main" tabIndex={-1}>{page}</main>
        </div>

        {jobId && <JobDetail id={jobId} onClose={() => setJobId(null)} />}
        {applicationId && <ApplicationDetail id={applicationId} onClose={() => setApplicationId(null)} />}
        {applyJob && <ApplyDialog job={applyJob} onClose={() => setApplyJob(null)} />}
        {feedback}
      </div>
    </ApplicantContext.Provider>
  )
}
