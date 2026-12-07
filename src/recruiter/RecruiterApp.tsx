import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Bell, Briefcase, Building2, CalendarClock, ChevronsLeft, ChevronsRight, Home, LayoutDashboard,
  Loader2, LogOut, Menu, PlusCircle, Settings, ShieldAlert, SquareKanban, Star, Users, X, Inbox,
} from 'lucide-react'
import { db, errorMessage, loadPrefs, savePrefs, type DashboardPrefs } from '../dashboard/lib'
import { useFeedback } from '../dashboard/Feedback'
import { Avatar } from '../dashboard/ui'
import '../dashboard/dashboard.css'
import { RecruiterContext, type RecruiterContextValue } from './context'
import type { InterviewTarget, RecruiterParams, RecruiterProfile, RecruiterSection } from './types'
import { ApplicationDetail } from './ApplicationDetail'
import { JobPreview } from './JobPreview'
import { InterviewForm } from './InterviewForm'
import { OverviewPage } from './pages/OverviewPage'
import { JobsPage } from './pages/JobsPage'
import { PostJobPage } from './pages/PostJobPage'
import { ApplicantsPage } from './pages/ApplicantsPage'
import { PipelinePage } from './pages/PipelinePage'
import { InterviewsPage } from './pages/InterviewsPage'
import { NotificationsPage } from './pages/NotificationsPage'
import { CompanyProfilePage } from './pages/CompanyProfilePage'
import { SettingsPage } from './pages/SettingsPage'
import { MySupportMessages } from '../dashboard/MySupportMessages'

type Props = {
  onLoginRequired: () => void
  onSignedOut: () => void
  onExit: () => void
}

type Guard =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ok'; me: RecruiterProfile; email: string | null }

const LOGIN = '__login__'
const PREFS_KEY = 'joblagbe.recruiter.prefs'

const NAV: { id: RecruiterSection; label: string; icon: ReactNode; group: 'main' | 'hire' | 'account' }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={17} />, group: 'main' },
  { id: 'jobs', label: 'My jobs', icon: <Briefcase size={17} />, group: 'main' },
  { id: 'post-job', label: 'Post a job', icon: <PlusCircle size={17} />, group: 'main' },
  { id: 'pipeline', label: 'Pipeline', icon: <SquareKanban size={17} />, group: 'hire' },
  { id: 'applicants', label: 'Applicants', icon: <Users size={17} />, group: 'hire' },
  { id: 'shortlisted', label: 'Shortlisted', icon: <Star size={17} />, group: 'hire' },
  { id: 'interviews', label: 'Interviews', icon: <CalendarClock size={17} />, group: 'hire' },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={17} />, group: 'hire' },
  { id: 'company', label: 'Company profile', icon: <Building2 size={17} />, group: 'account' },
  { id: 'support', label: 'Support messages', icon: <Inbox size={17} />, group: 'account' },
  { id: 'settings', label: 'Settings', icon: <Settings size={17} />, group: 'account' },
]
const GROUP_LABEL = { main: '', hire: 'Hiring', account: 'Account' } as const
const SECTIONS = new Set<RecruiterSection>(NAV.map((n) => n.id))
const HASH = '#/recruiter'

function sectionFromHash(): RecruiterSection {
  const m = window.location.hash.match(/^#\/recruiter\/?([a-z-]*)/)
  const s = (m?.[1] || 'overview') as RecruiterSection
  return SECTIONS.has(s) ? s : 'overview'
}

export default function RecruiterApp({ onLoginRequired, onSignedOut, onExit }: Props) {
  const [guard, setGuard] = useState<Guard>({ status: 'loading' })
  const [section, setSection] = useState<RecruiterSection>(sectionFromHash)
  const [params, setParams] = useState<RecruiterParams>({})
  const [prefs, setPrefsState] = useState<DashboardPrefs>(() => loadPrefs(PREFS_KEY))
  const [mobileNav, setMobileNav] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [applicationId, setApplicationId] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [interviewTarget, setInterviewTarget] = useState<InterviewTarget | null | undefined>(undefined)
  const [unread, setUnread] = useState<number | null>(null)
  const { toast, confirm, element: feedback } = useFeedback()
  const callbacks = useRef({ onLoginRequired, onExit })
  callbacks.current = { onLoginRequired, onExit }

  /* ---------------------------------------------------- authorization guard */
  const verify = useCallback(async (): Promise<Guard> => {
    const client = db()
    const { data: { user }, error } = await client.auth.getUser()
    if (error || !user) return { status: 'forbidden', message: LOGIN }
    const { data: profile, error: profileError } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle()
    if (profileError) return { status: 'error', message: errorMessage(profileError) }
    if (!profile || profile.role !== 'recruiter') return { status: 'forbidden', message: 'This area is only for recruiter accounts.' }
    if (profile.is_suspended) return { status: 'forbidden', message: 'This recruiter account is suspended. Please contact support.' }
    return { status: 'ok', me: profile as RecruiterProfile, email: user.email ?? null }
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
    const { data: sub } = db().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') callbacks.current.onLoginRequired()
    })
    return () => { cancelled = true; sub.subscription.unsubscribe() }
  }, [verify])

  const ensureRecruiter = useCallback(async () => {
    const g = await verify()
    if (g.status !== 'ok') {
      setGuard(g.status === 'forbidden' && g.message === LOGIN ? { status: 'forbidden', message: 'Your session has expired. Please sign in again.' } : g)
      throw new Error('Recruiter access could not be confirmed.')
    }
  }, [verify])

  const refreshMe = useCallback(async () => {
    const g = await verify()
    if (g.status === 'ok') setGuard(g)
  }, [verify])

  /* -------------------------------------------------------------- routing */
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

  const navigate = useCallback((next: RecruiterSection, nextParams: RecruiterParams = {}) => {
    setParams(nextParams)
    setSection(next)
    setApplicationId(null)
    setJobId(null)
    setMobileNav(false)
    if (window.location.hash !== `${HASH}/${next}`) window.history.pushState(null, '', `${HASH}/${next}`)
    document.querySelector('.adm-main')?.scrollTo({ top: 0 })
  }, [])

  const setPrefs = useCallback((next: DashboardPrefs) => { setPrefsState(next); savePrefs(PREFS_KEY, next) }, [])
  const notifyChanged = useCallback(() => setRefreshKey((k) => k + 1), [])

  /* ------------------------------------------------- unread notifications */
  useEffect(() => {
    if (guard.status !== 'ok') return
    let cancelled = false
    void db().from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', guard.me.id).is('read_at', null)
      .then(({ count, error }) => { if (!cancelled) setUnread(error ? null : count ?? 0) })
    return () => { cancelled = true }
  }, [guard, refreshKey])

  const signOut = async () => {
    const { error } = await db().auth.signOut()
    if (error) { toast(error.message, 'error'); return }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    onSignedOut()
  }

  const ctx = useMemo<RecruiterContextValue | null>(() => guard.status !== 'ok' ? null : ({
    me: guard.me,
    myEmail: guard.email,
    prefs,
    setPrefs,
    navigate,
    openApplication: (id: string) => { setJobId(null); setApplicationId(id) },
    openJob: (id: string) => { setApplicationId(null); setJobId(id) },
    openInterviewForm: (target: InterviewTarget | null) => setInterviewTarget(target),
    refreshKey,
    notifyChanged,
    toast,
    confirm,
    ensureRecruiter,
    refreshMe,
  }), [guard, prefs, setPrefs, navigate, refreshKey, notifyChanged, toast, confirm, ensureRecruiter, refreshMe])

  if (guard.status === 'loading') {
    return <div className="adm adm-center"><Loader2 className="adm-spin" size={26} /><p>Loading your recruiter workspace…</p></div>
  }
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
      case 'jobs': return <JobsPage key={pageKey} />
      case 'post-job': return <PostJobPage key={pageKey} editJobId={params.editJobId} />
      case 'pipeline': return <PipelinePage key={pageKey} params={params} />
      case 'applicants': return <ApplicantsPage key={pageKey} params={params} mode="all" />
      case 'shortlisted': return <ApplicantsPage key={pageKey} params={params} mode="shortlisted" />
      case 'interviews': return <InterviewsPage key={pageKey} params={params} />
      case 'notifications': return <NotificationsPage />
      case 'company': return <CompanyProfilePage />
      case 'settings': return <SettingsPage />
      case 'support': return <MySupportMessages userId={ctx.me.id} userName={ctx.me.full_name} userEmail={ctx.myEmail} toast={ctx.toast} />
    }
  })()
  const company = ctx.me.company_name || 'Your company'

  return (
    <RecruiterContext.Provider value={ctx}>
      <div className={`adm adm-shell adm-recruiter ${collapsed ? 'is-collapsed' : ''}`}>
        <a href="#rec-main" className="adm-skip" onClick={(e) => { e.preventDefault(); document.getElementById('rec-main')?.focus() }}>Skip to content</a>

        {mobileNav && <div className="adm-scrim" onClick={() => setMobileNav(false)} aria-hidden="true" />}
        <aside className={`adm-sidebar ${mobileNav ? 'is-open' : ''}`} aria-label="Recruiter navigation">
          <div className="adm-brand">
            <span className="adm-brand-mark"><Briefcase size={17} /></span>
            <span className="adm-brand-text">Job<span>Lagbe</span> <small>Recruiter</small></span>
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-only-mobile" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
          </div>
          <nav className="adm-nav">
            {(['main', 'hire', 'account'] as const).map((group) => (
              <div key={group} className="adm-nav-group">
                {GROUP_LABEL[group] && <p className="adm-nav-label">{GROUP_LABEL[group]}</p>}
                {NAV.filter((n) => n.group === group).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className={`adm-nav-item ${section === n.id ? 'is-active' : ''}`}
                    aria-current={section === n.id ? 'page' : undefined}
                    onClick={() => navigate(n.id)}
                    title={collapsed ? n.label : undefined}
                  >
                    {n.icon}
                    <span className="adm-nav-text">{n.label}</span>
                    {n.id === 'notifications' && !!unread && <span className="adm-nav-count">{unread}</span>}
                  </button>
                ))}
              </div>
            ))}
            <div className="adm-nav-group">
              <button type="button" className="adm-nav-item" onClick={() => void signOut()} title={collapsed ? 'Log out' : undefined}>
                <LogOut size={17} /><span className="adm-nav-text">Log out</span>
              </button>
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
              <button type="button" onClick={() => navigate('overview')}>Recruiter</button>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{current?.label}</span>
            </nav>
            <div className="adm-topbar-right">
              <button type="button" className="adm-btn adm-btn-primary adm-btn-sm adm-hide-sm" onClick={() => navigate('post-job')}><PlusCircle size={14} /> Post a job</button>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-bell" onClick={() => navigate('notifications')} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
                <Bell size={18} />
                {!!unread && <span className="adm-bell-dot">{unread > 99 ? '99+' : unread}</span>}
              </button>
              <div className="adm-account">
                <button type="button" className="adm-account-btn" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="menu">
                  <Avatar name={ctx.me.full_name || ctx.me.company_name} url={ctx.me.profile_photo_url || ctx.me.company_logo_url} size={30} />
                  <span className="adm-account-name">{company}</span>
                </button>
                {menuOpen && (
                  <>
                    <div className="adm-menu-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                    <div className="adm-menu" role="menu">
                      <div className="adm-menu-head"><strong>{ctx.me.full_name || 'Recruiter'}</strong><span>{company}{ctx.me.designation ? ` · ${ctx.me.designation}` : ''}</span><span>{ctx.myEmail}</span></div>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('company') }}><Building2 size={15} /> Company profile</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('settings') }}><Settings size={15} /> Settings</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onExit() }}><Home size={15} /> View public site</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void signOut() }}><LogOut size={15} /> Log out</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <main id="rec-main" className="adm-main" tabIndex={-1}>
            {page}
          </main>
        </div>

        {applicationId && <ApplicationDetail id={applicationId} onClose={() => setApplicationId(null)} />}
        {jobId && <JobPreview id={jobId} onClose={() => setJobId(null)} />}
        {interviewTarget !== undefined && <InterviewForm target={interviewTarget} onClose={() => setInterviewTarget(undefined)} />}
        {feedback}
      </div>
    </RecruiterContext.Provider>
  )
}
