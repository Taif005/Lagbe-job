import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  BarChart3, Bell, Briefcase, Building2, ChevronsLeft, ChevronsRight, FileText, Home,
  LayoutDashboard, Loader2, LogOut, Mail, Menu, Settings, ShieldAlert,
  UserCircle, Users, UserSearch, ClipboardList, X, CheckCircle2, AlertTriangle, Info,
} from 'lucide-react'
import { AdminContext, type AdminContextValue, type ConfirmOptions, type ConfirmResult, type ToastType } from './hooks'
import { db, errorMessage, loadPrefs, savePrefs, type AdminPrefs } from './lib'
import type { AdminSection, Profile, SectionParams } from './types'
import { Avatar, Modal } from './ui'
import { UserDetail } from './UserDetail'
import { JobDetail } from './JobDetail'
import { OverviewPage } from './pages/OverviewPage'
import { UsersPage } from './pages/UsersPage'
import { JobsPage } from './pages/JobsPage'
import { RecruitersPage } from './pages/RecruitersPage'
import { ApplicantsPage } from './pages/ApplicantsPage'
import { ApplicationsPage } from './pages/ApplicationsPage'
import { ResumesPage } from './pages/ResumesPage'
import { ReportsPage } from './pages/ReportsPage'
import { MessagesPage } from './pages/MessagesPage'
import { SettingsPage } from './pages/SettingsPage'
import { ProfilePage } from './pages/ProfilePage'
import './admin.css'

type Props = {
  /** Called when there is no signed-in session: show the existing admin login. */
  onLoginRequired: () => void
  /** Called after signing out. */
  onSignedOut: () => void
  /** Leave the admin area (back to the public site). */
  onExit: () => void
}

type Guard =
  | { status: 'loading' }
  | { status: 'forbidden'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ok'; me: Profile; email: string | null }

const NAV: { id: AdminSection; label: string; icon: ReactNode; group: 'main' | 'manage' | 'insight' | 'account' }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={17} />, group: 'main' },
  { id: 'users', label: 'Users', icon: <Users size={17} />, group: 'manage' },
  { id: 'jobs', label: 'Jobs', icon: <Briefcase size={17} />, group: 'manage' },
  { id: 'recruiters', label: 'Recruiters', icon: <Building2 size={17} />, group: 'manage' },
  { id: 'applicants', label: 'Applicants', icon: <UserSearch size={17} />, group: 'manage' },
  { id: 'applications', label: 'Applications', icon: <ClipboardList size={17} />, group: 'manage' },
  { id: 'resumes', label: 'Resumes', icon: <FileText size={17} />, group: 'manage' },
  { id: 'reports', label: 'Reports', icon: <BarChart3 size={17} />, group: 'insight' },
  { id: 'messages', label: 'Messages', icon: <Mail size={17} />, group: 'insight' },
  { id: 'settings', label: 'Settings', icon: <Settings size={17} />, group: 'account' },
  { id: 'profile', label: 'My profile', icon: <UserCircle size={17} />, group: 'account' },
]
const GROUP_LABEL = { main: '', manage: 'Management', insight: 'Insights', account: 'Account' } as const
const SECTIONS = new Set<AdminSection>(NAV.map((n) => n.id))

function sectionFromHash(): AdminSection {
  const match = window.location.hash.match(/^#\/admin\/?([a-z-]*)/)
  const s = (match?.[1] || 'overview') as AdminSection
  return SECTIONS.has(s) ? s : 'overview'
}

type Toast = { id: number; message: string; type: ToastType }
type PendingConfirm = ConfirmOptions & { resolve: (r: ConfirmResult) => void }

export default function AdminApp({ onLoginRequired, onSignedOut, onExit }: Props) {
  const [guard, setGuard] = useState<Guard>({ status: 'loading' })
  const [section, setSection] = useState<AdminSection>(sectionFromHash)
  const [params, setParams] = useState<SectionParams>({})
  const [prefs, setPrefsState] = useState<AdminPrefs>(loadPrefs)
  const [mobileNav, setMobileNav] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [confirmInput, setConfirmInput] = useState('')
  const [userId, setUserId] = useState<string | null>(null)
  const [jobId, setJobId] = useState<string | null>(null)
  const [newMessages, setNewMessages] = useState<number | null>(null)
  const toastId = useRef(0)
  const callbacks = useRef({ onLoginRequired, onExit })
  callbacks.current = { onLoginRequired, onExit }

  /* ---------------------------------------------------- authorization guard */
  const verify = useCallback(async (): Promise<Guard> => {
    const client = db()
    // getUser() validates the JWT with Supabase Auth (not just local storage).
    const { data: { user }, error } = await client.auth.getUser()
    if (error || !user) return { status: 'forbidden', message: '__login__' }
    const { data: profile, error: profileError } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle()
    if (profileError) return { status: 'error', message: errorMessage(profileError) }
    if (!profile || profile.role !== 'admin') return { status: 'forbidden', message: 'This account does not have administrator access.' }
    if (profile.is_suspended) return { status: 'forbidden', message: 'This administrator account is suspended.' }
    return { status: 'ok', me: profile as Profile, email: user.email ?? null }
  }, [])

  useEffect(() => {
    let cancelled = false
    verify()
      .then((g) => {
        if (cancelled) return
        if (g.status === 'forbidden' && g.message === '__login__') { callbacks.current.onLoginRequired(); return }
        setGuard(g)
      })
      .catch((e: unknown) => { if (!cancelled) setGuard({ status: 'error', message: errorMessage(e) }) })

    const { data: sub } = db().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') callbacks.current.onLoginRequired()
    })
    return () => { cancelled = true; sub.subscription.unsubscribe() }
  }, [verify])

  const ensureAdmin = useCallback(async () => {
    const g = await verify()
    if (g.status !== 'ok') {
      setGuard(g.status === 'forbidden' && g.message === '__login__' ? { status: 'forbidden', message: 'Your session has expired. Please sign in again.' } : g)
      throw new Error('Administrator access could not be confirmed.')
    }
  }, [verify])

  const refreshMe = useCallback(async () => {
    const g = await verify()
    if (g.status === 'ok') setGuard(g)
  }, [verify])

  /* ------------------------------------------------------------- routing */
  useEffect(() => {
    if (!window.location.hash.startsWith('#/admin')) window.history.replaceState(null, '', `#/admin/${section}`)
    const onHash = () => {
      if (!window.location.hash.startsWith('#/admin')) { callbacks.current.onExit(); return }
      setSection(sectionFromHash())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const navigate = useCallback((next: AdminSection, nextParams: SectionParams = {}) => {
    setParams(nextParams)
    setSection(next)
    setUserId(null)
    setJobId(null)
    setMobileNav(false)
    if (window.location.hash !== `#/admin/${next}`) window.history.pushState(null, '', `#/admin/${next}`)
    document.querySelector('.adm-main')?.scrollTo({ top: 0 })
  }, [])

  /* ------------------------------------------------------ toast / confirm */
  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++toastId.current
    setToasts((t) => [...t.slice(-3), { id, message, type }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 8000 : 4500)
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => new Promise<ConfirmResult>((resolve) => {
    setConfirmInput('')
    setPending({ ...options, resolve })
  }), [])

  const closeConfirm = (confirmed: boolean) => {
    pending?.resolve({ confirmed, input: confirmInput.trim() })
    setPending(null)
  }

  const setPrefs = useCallback((next: AdminPrefs) => { setPrefsState(next); savePrefs(next) }, [])
  const notifyChanged = useCallback(() => setRefreshKey((k) => k + 1), [])

  /* ----------------------------------------------- unread message badge */
  useEffect(() => {
    if (guard.status !== 'ok') return
    let cancelled = false
    void db().from('contact_messages').select('id', { count: 'exact', head: true }).eq('status', 'new')
      .then(({ count, error }) => { if (!cancelled) setNewMessages(error ? null : count ?? 0) })
    return () => { cancelled = true }
  }, [guard.status, refreshKey])

  const signOut = async () => {
    const { error } = await db().auth.signOut()
    if (error) { toast(error.message, 'error'); return }
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    onSignedOut()
  }

  const ctx = useMemo<AdminContextValue | null>(() => guard.status !== 'ok' ? null : ({
    me: guard.me,
    myEmail: guard.email,
    prefs,
    setPrefs,
    navigate,
    openUser: (id: string) => { setJobId(null); setUserId(id) },
    openJob: (id: string) => { setUserId(null); setJobId(id) },
    refreshKey,
    notifyChanged,
    toast,
    confirm,
    ensureAdmin,
    refreshMe,
  }), [guard, prefs, setPrefs, navigate, refreshKey, notifyChanged, toast, confirm, ensureAdmin, refreshMe])

  /* -------------------------------------------------------- guard screens */
  if (guard.status === 'loading') {
    return <div className="adm adm-center"><Loader2 className="adm-spin" size={26} /><p>Verifying administrator access…</p></div>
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
      case 'users': return <UsersPage key={pageKey} params={params} />
      case 'jobs': return <JobsPage key={pageKey} params={params} />
      case 'recruiters': return <RecruitersPage />
      case 'applicants': return <ApplicantsPage />
      case 'applications': return <ApplicationsPage key={pageKey} params={params} />
      case 'resumes': return <ResumesPage key={pageKey} params={params} />
      case 'reports': return <ReportsPage />
      case 'messages': return <MessagesPage />
      case 'settings': return <SettingsPage />
      case 'profile': return <ProfilePage />
    }
  })()

  return (
    <AdminContext.Provider value={ctx}>
      <div className={`adm adm-shell ${collapsed ? 'is-collapsed' : ''}`}>
        <a href="#adm-main" className="adm-skip" onClick={(e) => { e.preventDefault(); document.getElementById('adm-main')?.focus() }}>Skip to content</a>

        {mobileNav && <div className="adm-scrim" onClick={() => setMobileNav(false)} aria-hidden="true" />}
        <aside className={`adm-sidebar ${mobileNav ? 'is-open' : ''}`} aria-label="Admin navigation">
          <div className="adm-brand">
            <span className="adm-brand-mark"><Briefcase size={17} /></span>
            <span className="adm-brand-text">Job<span>Lagbe</span> <small>Admin</small></span>
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-only-mobile" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
          </div>
          <nav className="adm-nav">
            {(['main', 'manage', 'insight', 'account'] as const).map((group) => (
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
                    {n.id === 'messages' && !!newMessages && <span className="adm-nav-count">{newMessages}</span>}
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
              <button type="button" onClick={() => navigate('overview')}>Admin</button>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{current?.label}</span>
            </nav>
            <div className="adm-topbar-right">
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-bell" onClick={() => navigate('messages')} aria-label={`Contact messages${newMessages ? `, ${newMessages} new` : ''}`}>
                <Bell size={18} />
                {!!newMessages && <span className="adm-bell-dot">{newMessages > 99 ? '99+' : newMessages}</span>}
              </button>
              <div className="adm-account">
                <button type="button" className="adm-account-btn" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-haspopup="menu">
                  <Avatar name={ctx.me.full_name} url={ctx.me.profile_photo_url} size={30} />
                  <span className="adm-account-name">{ctx.me.full_name || 'Administrator'}</span>
                </button>
                {menuOpen && (
                  <>
                    <div className="adm-menu-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                    <div className="adm-menu" role="menu">
                      <div className="adm-menu-head"><strong>{ctx.me.full_name || 'Administrator'}</strong><span>{ctx.myEmail}</span></div>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('profile') }}><UserCircle size={15} /> My profile</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); navigate('settings') }}><Settings size={15} /> Settings</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onExit() }}><Home size={15} /> View public site</button>
                      <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void signOut() }}><LogOut size={15} /> Log out</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </header>

          <main id="adm-main" className="adm-main" tabIndex={-1}>
            {page}
          </main>
        </div>

        {userId && <UserDetail id={userId} onClose={() => setUserId(null)} />}
        {jobId && <JobDetail id={jobId} onClose={() => setJobId(null)} />}

        <Modal
          open={!!pending}
          title={pending?.title ?? ''}
          onClose={() => closeConfirm(false)}
          footer={pending && (
            <>
              <button type="button" className="adm-btn" onClick={() => closeConfirm(false)}>Cancel</button>
              <button
                type="button"
                className={`adm-btn ${pending.danger ? 'adm-btn-danger' : 'adm-btn-primary'}`}
                disabled={!!pending.requireText && confirmInput.trim() !== pending.requireText}
                onClick={() => closeConfirm(true)}
              >
                {pending.confirmLabel ?? 'Confirm'}
              </button>
            </>
          )}
        >
          {pending && (
            <div className="adm-confirm">
              {pending.danger && <span className="adm-confirm-icon"><AlertTriangle size={20} /></span>}
              <div>
                <p>{pending.message}</p>
                {(pending.requireText || pending.inputLabel) && (
                  <label className="adm-field">
                    <span>{pending.requireText ? <>Type <code>{pending.requireText}</code> to confirm</> : pending.inputLabel}</span>
                    <input value={confirmInput} onChange={(e) => setConfirmInput(e.target.value)} maxLength={500} autoComplete="off" />
                  </label>
                )}
              </div>
            </div>
          )}
        </Modal>

        <div className="adm-toasts" aria-live="polite" aria-atomic="false">
          {toasts.map((t) => (
            <div key={t.id} className={`adm-toast adm-toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
              {t.type === 'success' ? <CheckCircle2 size={16} /> : t.type === 'error' ? <AlertTriangle size={16} /> : <Info size={16} />}
              <span>{t.message}</span>
              <button type="button" aria-label="Dismiss" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}><X size={14} /></button>
            </div>
          ))}
        </div>
      </div>
    </AdminContext.Provider>
  )
}
