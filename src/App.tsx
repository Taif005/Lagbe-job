import { useState, type FormEvent } from 'react'
import {
  ArrowRight, Bookmark, Briefcase, Building2, CheckCircle2, ChevronRight,
  FileText, GraduationCap, LockKeyhole, Mail, Menu, MessageCircle, Search,
  ShieldCheck, Sparkles, Users, X,
} from 'lucide-react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import './styles.css'

type Page = 'home' | 'login' | 'register' | 'forgot' | 'practice' | 'contact' | 'admin' | 'admin-dashboard' | 'profile' | 'applicant-dashboard' | 'recruiter-dashboard'
type Role = 'applicant' | 'recruiter' | 'admin'
type NoticeType = 'success' | 'error' | 'info'

const practiceQuestions = [
  { question: 'Tell me about yourself.', tip: 'Briefly describe your background, relevant skills, achievements, and career goals.' },
  { question: 'Why do you want this job?', tip: 'Connect your skills and interests to the role and explain how you could contribute.' },
  { question: 'What are your greatest strengths?', tip: 'Choose two or three strengths relevant to the job and support them with examples.' },
  { question: 'Describe a challenge you overcame.', tip: 'Explain the situation, the action you took, and the result you achieved.' },
]

const sampleJobs = [
  { id: 'job-1', title: 'Frontend Developer', company: 'Technology & Software', location: 'Dhaka, Bangladesh', category: 'Technology', icon: 'code' },
  { id: 'job-2', title: 'Digital Marketing Executive', company: 'Marketing & Communications', location: 'Dhaka, Bangladesh', category: 'Marketing', icon: 'marketing' },
  { id: 'job-3', title: 'Junior Business Analyst', company: 'Business & Consulting', location: 'Remote / Bangladesh', category: 'Business', icon: 'business' },
]

function App() {
  const [page, setPage] = useState<Page>('home')
  const [role, setRole] = useState<Role>('applicant')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [noticeType, setNoticeType] = useState<NoticeType>('info')
  const [loading, setLoading] = useState(false)
  const [practiceAnswer, setPracticeAnswer] = useState('')
  const [questionIndex, setQuestionIndex] = useState(0)
  const [savedJobs, setSavedJobs] = useState<string[]>([])
  const [adminStats, setAdminStats] = useState({ users: 0, applicants: 0, recruiters: 0, jobs: 0, applications: 0, messages: 0 })
  const [adminStatsLoading, setAdminStatsLoading] = useState(false)
  const [adminStatsError, setAdminStatsError] = useState('')
  const [profileData, setProfileData] = useState<Record<string, string>>({})

  const showNotice = (message: string, type: NoticeType = 'info') => { setNotice(message); setNoticeType(type) }
  const clearNotice = () => setNotice('')
  const go = (next: Page) => { setPage(next); clearNotice(); setLoading(false); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const openLogin = (selectedRole: Role = 'applicant') => { setRole(selectedRole); go(selectedRole === 'admin' ? 'admin' : 'login') }

  const loadAdminDashboard = async () => {
    if (!supabase) { setAdminStatsError('Supabase is not configured.'); return }
    setAdminStatsLoading(true); setAdminStatsError('')
    try {
      const [users, jobs, applications, messages, applicants, recruiters] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('jobs').select('id', { count: 'exact', head: true }),
        supabase.from('applications').select('id', { count: 'exact', head: true }),
        supabase.from('contact_messages').select('id', { count: 'exact', head: true }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'employee'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'recruiter'),
      ])
      const failed = [users, jobs, applications, messages, applicants, recruiters].find((r) => r.error)
      if (failed?.error) setAdminStatsError(`Some totals could not be loaded: ${failed.error.message}`)
      setAdminStats({ users: users.count ?? 0, jobs: jobs.count ?? 0, applications: applications.count ?? 0, messages: messages.count ?? 0, applicants: applicants.count ?? 0, recruiters: recruiters.count ?? 0 })
    } catch { setAdminStatsError('Could not load dashboard totals. Please try again.') }
    finally { setAdminStatsLoading(false) }
  }

  const handleRegister = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); clearNotice()
    if (!supabase) { showNotice('Supabase is not configured. Check your environment settings.', 'error'); return }
    const form = new FormData(e.currentTarget)
    const fullName = String(form.get('fullName') || '').trim()
    const email = String(form.get('email') || '').trim().toLowerCase()
    const password = String(form.get('password') || '')
    const confirmPassword = String(form.get('confirmPassword') || '')
    if (role === 'admin') { showNotice('Administrator accounts cannot be created through public registration.', 'error'); return }
    if (fullName.length < 2) { showNotice('Please enter your full name.', 'error'); return }
    if (password.length < 8) { showNotice('Use a password with at least 8 characters.', 'error'); return }
    if (password !== confirmPassword) { showNotice('The passwords do not match.', 'error'); return }
    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName, role: role === 'recruiter' ? 'recruiter' : 'employee' }, emailRedirectTo: `${window.location.origin}/` } })
      if (error) { showNotice(error.message, 'error'); return }
      if (!data.user) { showNotice('Registration could not be completed. Please try again.', 'error'); return }
      if (!data.session) { showNotice('Registration received! Open the verification link sent to your email, then return here and sign in.', 'success'); return }
      showNotice('Your account was created. You can now sign in.', 'success'); setPage('login')
    } catch { showNotice('Something went wrong during registration. Please try again.', 'error') }
    finally { setLoading(false) }
  }

  const handleSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); clearNotice()
    if (!supabase) { showNotice('Supabase is not configured. Please check your environment settings.', 'error'); return }
    const form = new FormData(e.currentTarget)
    const fields = ['full_name', 'phone', 'location', 'headline', 'education', 'skills', 'experience', 'company_name', 'designation', 'company_location', 'company_website', 'company_description', 'profile_photo_url', 'company_logo_url']
    const values: Record<string, string> = {}
    fields.forEach((field) => { values[field] = String(form.get(field) ?? '').trim() })
    setLoading(true)
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError) { showNotice(`Could not verify your sign-in: ${userError.message}`, 'error'); return }
      if (!user) { showNotice('Your session has expired. Please sign in again.', 'error'); return }
      const { data: existingProfile, error: readError } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
      if (readError) { showNotice(`Could not check your profile: ${readError.message}`, 'error'); return }
      const databaseRole = existingProfile?.role ?? (role === 'recruiter' ? 'recruiter' : 'employee')
      const { data: savedProfile, error: saveError } = await supabase.from('profiles').upsert({ id: user.id, ...values, role: databaseRole }, { onConflict: 'id' }).select('*').single()
      if (saveError) { console.error('Profile save failed:', saveError); showNotice(`Profile could not be saved: ${saveError.message}`, 'error'); return }
      if (!savedProfile) { showNotice('Supabase did not return the saved profile. Check your database permissions.', 'error'); return }
      setProfileData(Object.fromEntries(Object.entries(savedProfile as Record<string, unknown>).map(([key, value]) => [key, value == null ? '' : String(value)])))
      const savedRole = String(savedProfile.role ?? databaseRole)
      setRole(savedRole === 'employee' ? 'applicant' : savedRole === 'recruiter' ? 'recruiter' : 'admin')
      setNotice(''); setMobileMenuOpen(false)
      if (savedRole === 'admin') { setPage('admin-dashboard'); await loadAdminDashboard() }
      else if (savedRole === 'recruiter') setPage('recruiter-dashboard')
      else setPage('applicant-dashboard')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) {
      console.error('Unexpected profile save error:', error)
      showNotice(error instanceof Error ? `Unexpected error: ${error.message}` : 'An unexpected error occurred while saving your profile.', 'error')
    } finally { setLoading(false) }
  }

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); clearNotice()
    if (!supabase) { showNotice('Supabase is not configured. Please check your .env.local file.', 'error'); return }
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email') || '').trim().toLowerCase()
    const password = String(form.get('password') || '')
    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) { showNotice(error.message, 'error'); return }
      if (!data.user) { showNotice('We could not verify your account. Please try again.', 'error'); return }
      const { data: existingProfile, error: profileError } = await supabase.from('profiles').select('*').eq('id', data.user.id).maybeSingle()
      if (profileError) { await supabase.auth.signOut(); showNotice(`Your profile could not be loaded: ${profileError.message}`, 'error'); return }

      // Some accounts may have been created before a profiles row existed. Create
      // the basic row from trusted Auth user metadata so they can finish their profile.
      const metadataRole = data.user.user_metadata?.role
      const safeMetadataRole = metadataRole === 'recruiter' || metadataRole === 'admin' || metadataRole === 'employee'
        ? metadataRole
        : (role === 'recruiter' ? 'recruiter' : role === 'admin' ? 'admin' : 'employee')
      let profile = existingProfile
      if (!profile) {
        const { data: createdProfile, error: createProfileError } = await supabase
          .from('profiles')
          .upsert({
            id: data.user.id,
            full_name: String(data.user.user_metadata?.full_name ?? '').trim(),
            role: safeMetadataRole,
          }, { onConflict: 'id' })
          .select('*')
          .single()
        if (createProfileError || !createdProfile) {
          await supabase.auth.signOut()
          showNotice(`Your profile could not be created: ${createProfileError?.message ?? 'No profile was returned by the database.'}`, 'error')
          return
        }
        profile = createdProfile
      }

      const expectedRole = role === 'applicant' ? 'employee' : role
      if (profile.role !== expectedRole) { await supabase.auth.signOut(); showNotice('This account does not match the selected account type. Please choose the correct login.', 'error'); return }
      setRole(profile.role === 'employee' ? 'applicant' : profile.role)
      setProfileData(Object.fromEntries(Object.entries(profile as Record<string, unknown>).map(([key, value]) => [key, value == null ? '' : String(value)])))
      setNotice(''); setMobileMenuOpen(false)
      if (profile.role === 'admin') { setPage('admin-dashboard'); await loadAdminDashboard() }
      else if (profile.role === 'recruiter') setPage('recruiter-dashboard')
      else setPage('applicant-dashboard')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) { console.error('Login error:', error); showNotice(error instanceof Error ? error.message : 'Something went wrong while signing in. Please try again.', 'error') }
    finally { setLoading(false) }
  }

  const handleForgotPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); clearNotice()
    if (!supabase) { showNotice('Supabase is not configured. Please check your .env.local file.', 'error'); return }
    const email = String(new FormData(e.currentTarget).get('email') || '').trim()
    setLoading(true)
    try { const { error } = await supabase.auth.resetPasswordForEmail(email); if (error) { showNotice(error.message, 'error'); return }; showNotice('If this email belongs to an account, recovery instructions will be sent. Check your inbox and spam folder.', 'success') }
    catch { showNotice('Unable to request password recovery. Please try again.', 'error') }
    finally { setLoading(false) }
  }

  const handleContact = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); clearNotice()
    if (!supabase) { showNotice('Supabase is not configured. Your message was not sent.', 'error'); return }
    const element = e.currentTarget; const form = new FormData(element)
    const values = { name: String(form.get('name') || '').trim(), email: String(form.get('email') || '').trim(), subject: String(form.get('subject') || '').trim(), message: String(form.get('message') || '').trim() }
    setLoading(true)
    try { const { error } = await supabase.from('contact_messages').insert(values); if (error) { showNotice(`Your message could not be saved: ${error.message}`, 'error'); return }; element.reset(); showNotice('Your message has been sent successfully.', 'success') }
    catch { showNotice('Unable to send your message. Please try again.', 'error') }
    finally { setLoading(false) }
  }

  const signOut = async () => {
    if (supabase) { const { error } = await supabase.auth.signOut(); if (error) { showNotice(error.message, 'error'); return } }
    setProfileData({}); setRole('applicant'); go('home'); showNotice('You have been signed out.', 'success')
  }
  const toggleSavedJob = (jobId: string) => {
    const alreadySaved = savedJobs.includes(jobId)
    setSavedJobs((current) => alreadySaved ? current.filter((id) => id !== jobId) : [...current, jobId])
    showNotice(alreadySaved ? 'Job removed from your saved list.' : 'Job saved for this session. Sign in to build a persistent saved-jobs list.', 'info')
  }
  const renderNotice = () => notice ? <p className="inline-notice" role="status" aria-live="polite" data-type={noticeType}>{notice}</p> : null

  const renderLogin = () => <section className="subpage"><button type="button" className="back-link" onClick={() => go('home')}><ChevronRight size={16} className="back-chevron" /> Back to home</button><div className="auth-layout"><aside className="auth-aside"><p className="eyebrow"><Sparkles size={15} /> YOUR NEXT CHAPTER</p><h2>Every great career starts with a <em>first step.</em></h2><p>Sign in to continue your journey, prepare for interviews, and explore opportunities with Job Hunt.</p><div className="aside-note"><ShieldCheck size={22} /><div><strong>Your account, your journey</strong><p>Account access is verified through Supabase authentication.</p></div></div></aside><div className="auth-card"><div className="auth-mark">{role === 'admin' ? <ShieldCheck size={27} /> : <LockKeyhole size={27} />}</div><p className="eyebrow">{role === 'admin' ? 'RESTRICTED ACCESS' : 'WELCOME BACK'}</p><h1>{role === 'admin' ? 'Administrator login' : role === 'recruiter' ? 'Recruiter login' : 'Sign in to Job Hunt'}</h1><p className="muted-copy">{role === 'admin' ? 'Sign in using an authorized administrator account.' : role === 'recruiter' ? 'Sign in to manage your recruitment activities.' : 'Access your account and continue your career journey.'}</p>{role !== 'admin' && <div className="role-switch"><button type="button" className={role === 'applicant' ? 'active' : ''} onClick={() => { setRole('applicant'); clearNotice() }}><Users size={17} /> Applicant</button><button type="button" className={role === 'recruiter' ? 'active' : ''} onClick={() => { setRole('recruiter'); clearNotice() }}><Building2 size={17} /> Recruiter</button></div>}<form onSubmit={handleLogin}><label htmlFor="login-email">Email address</label><input id="login-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required /><div className="label-row"><label htmlFor="login-password">Password</label><button type="button" className="inline-link" onClick={() => go('forgot')}>Forgot password?</button></div><input id="login-password" name="password" type="password" placeholder="Enter your password" autoComplete="current-password" required minLength={6} /><button className="button button-dark full-width" type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}{role === 'admin' ? <p className="auth-footnote"><button type="button" className="inline-link" onClick={() => { setRole('applicant'); go('contact') }}>Back to Contact Us</button></p> : <p className="auth-footnote">New to Job Hunt? <button type="button" className="inline-link" onClick={() => go('register')}>Create an account</button></p>}<div className="auth-security"><ShieldCheck size={16} /> Your sign-in is handled by Supabase Auth.</div></div></div></section>

  const renderRegister = () => <section className="subpage"><button type="button" className="back-link" onClick={() => go('login')}><ChevronRight size={16} className="back-chevron" /> Back to sign in</button><div className="auth-layout"><aside className="auth-aside"><p className="eyebrow"><Sparkles size={15} /> START YOUR JOURNEY</p><h2>Create your account and take the <em>next step.</em></h2><p>Join Job Hunt to explore opportunities or connect with candidates. Verify your email once, then sign in normally on future visits.</p><div className="aside-note"><ShieldCheck size={22} /><div><strong>Email verification protects your account</strong><p>We will ask you to verify your email when you register for the first time.</p></div></div></aside><div className="auth-card"><div className="auth-mark"><Users size={27} /></div><p className="eyebrow">CREATE YOUR ACCOUNT</p><h1>{role === 'recruiter' ? 'Recruiter registration' : 'Applicant registration'}</h1><p className="muted-copy">Choose your account type and enter your details below.</p><div className="role-switch"><button type="button" className={role === 'applicant' ? 'active' : ''} onClick={() => { setRole('applicant'); clearNotice() }}><Users size={17} /> Applicant</button><button type="button" className={role === 'recruiter' ? 'active' : ''} onClick={() => { setRole('recruiter'); clearNotice() }}><Building2 size={17} /> Recruiter</button></div><form onSubmit={handleRegister}><label htmlFor="register-full-name">Full name</label><input id="register-full-name" name="fullName" type="text" placeholder="Your full name" autoComplete="name" minLength={2} maxLength={100} required /><label htmlFor="register-email">Email address</label><input id="register-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required /><label htmlFor="register-password">Password</label><input id="register-password" name="password" type="password" placeholder="At least 8 characters" autoComplete="new-password" minLength={8} required /><label htmlFor="register-confirm-password">Confirm password</label><input id="register-confirm-password" name="confirmPassword" type="password" placeholder="Enter the password again" autoComplete="new-password" minLength={8} required /><button className="button button-dark full-width" type="submit" disabled={loading}>{loading ? 'Creating account...' : 'Create account'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}<p className="auth-footnote">Already registered? <button type="button" className="inline-link" onClick={() => go('login')}>Sign in</button></p><div className="auth-security"><ShieldCheck size={16} /> Your password is handled securely by Supabase Auth.</div></div></div></section>

  const renderProfile = () => {
    const isRecruiter = role === 'recruiter'
    return <section className="subpage profile-page"><div className="section-wrap"><button type="button" className="back-link" onClick={() => go(isRecruiter ? 'recruiter-dashboard' : 'applicant-dashboard')}><ChevronRight size={16} className="back-chevron" /> Back to dashboard</button><div className="section-heading"><p className="eyebrow">{isRecruiter ? 'RECRUITER ACCOUNT' : 'APPLICANT ACCOUNT'}</p><h1>{isRecruiter ? 'Build your recruiter profile.' : 'Make your profile stand out.'}</h1><p>{isRecruiter ? 'Tell candidates about you and your company.' : 'Help employers understand your background and skills.'}</p></div>{renderNotice()}<form className="profile-form" onSubmit={handleSaveProfile}><section className="profile-card"><h2>Personal information</h2><div className="profile-grid"><label>Full name<input name="full_name" defaultValue={profileData.full_name || ''} required minLength={2} /></label><label>Phone number<input name="phone" type="tel" defaultValue={profileData.phone || ''} placeholder="+880..." /></label><label>Location<input name="location" defaultValue={profileData.location || ''} placeholder="Dhaka, Bangladesh" /></label><label>Profile photo URL<input name="profile_photo_url" type="url" defaultValue={profileData.profile_photo_url || ''} placeholder="https://..." /></label></div></section>{isRecruiter ? <section className="profile-card"><h2>Company information</h2><div className="profile-grid"><label>Company name<input name="company_name" defaultValue={profileData.company_name || ''} required /></label><label>Your designation<input name="designation" defaultValue={profileData.designation || ''} placeholder="HR Manager, Recruiter..." /></label><label>Company location<input name="company_location" defaultValue={profileData.company_location || ''} /></label><label>Company website<input name="company_website" type="url" defaultValue={profileData.company_website || ''} placeholder="https://..." /></label><label>Company logo URL<input name="company_logo_url" type="url" defaultValue={profileData.company_logo_url || ''} placeholder="https://..." /></label><label className="profile-full">Company description<textarea name="company_description" rows={4} defaultValue={profileData.company_description || ''} /></label></div></section> : <section className="profile-card"><h2>Career information</h2><div className="profile-grid"><label className="profile-full">Professional headline<input name="headline" defaultValue={profileData.headline || ''} placeholder="e.g. Junior Frontend Developer" /></label><label>Education<textarea name="education" rows={3} defaultValue={profileData.education || ''} placeholder="Degree, institution, graduation year" /></label><label>Skills<textarea name="skills" rows={3} defaultValue={profileData.skills || ''} placeholder="React, communication, Excel..." /></label><label className="profile-full">Experience<textarea name="experience" rows={4} defaultValue={profileData.experience || ''} placeholder="Work history, internships, projects, achievements" /></label></div></section>}<div className="profile-actions"><button className="button button-dark" type="submit" disabled={loading}>{loading ? 'Saving...' : 'Save profile'}</button><button className="button button-outline" type="button" onClick={() => void signOut()}>Sign out</button></div></form></div></section>
  }

  const renderAdminDashboard = () => <section className="subpage"><div className="section-wrap"><div className="section-heading"><p className="eyebrow"><ShieldCheck size={15} /> ADMINISTRATION</p><h1>Admin dashboard</h1><p>Monitor the Job Hunt platform from one place.</p></div><div className="admin-dashboard-toolbar"><p className="muted-copy">Overview of records currently available in your Supabase database.</p><div className="admin-dashboard-actions"><button type="button" className="button button-outline" onClick={() => void loadAdminDashboard()} disabled={adminStatsLoading}>{adminStatsLoading ? 'Refreshing...' : 'Refresh totals'}</button><button type="button" className="button button-dark" onClick={() => void signOut()}>Sign out</button></div></div>{adminStatsError && <p className="inline-notice" role="status" data-type="error">{adminStatsError}</p>}<div className="admin-stats-grid">{[{ label: 'Total profiles', value: adminStats.users, icon: <Users size={22} />, detail: 'Records in profiles' }, { label: 'Applicants', value: adminStats.applicants, icon: <Users size={22} />, detail: 'Role employee' }, { label: 'Recruiters', value: adminStats.recruiters, icon: <Building2 size={22} />, detail: 'Role recruiter' }, { label: 'Job listings', value: adminStats.jobs, icon: <Briefcase size={22} />, detail: 'Records in jobs' }, { label: 'Applications', value: adminStats.applications, icon: <FileText size={22} />, detail: 'Records in applications' }, { label: 'Contact messages', value: adminStats.messages, icon: <MessageCircle size={22} />, detail: 'Records in contact_messages' }].map((item) => <article className="admin-stat-card" key={item.label}><span className="admin-stat-icon">{item.icon}</span><p>{item.label}</p><strong>{adminStatsLoading ? '…' : item.value}</strong><small>{item.detail}</small></article>)}</div><div className="admin-panel"><h2>Next management tools</h2><p className="muted-copy">User management, job moderation, application monitoring, and a contact inbox need their own secure actions and views.</p></div></div></section>

  const renderApplicantDashboard = () => <section className="subpage"><div className="section-wrap"><div className="section-heading"><p className="eyebrow">APPLICANT WORKSPACE</p><h1>Welcome, {profileData.full_name || 'Job Seeker'}!</h1><p>Explore opportunities, maintain your profile, and prepare for your next interview.</p></div>{renderNotice()}<div className="admin-stats-grid"><article className="admin-stat-card"><span className="admin-stat-icon"><Bookmark size={22} /></span><p>Saved jobs</p><strong>{savedJobs.length}</strong><small>Saved during this session</small></article><article className="admin-stat-card"><span className="admin-stat-icon"><FileText size={22} /></span><p>Applications</p><strong>—</strong><small>Application tracking is not connected yet</small></article><article className="admin-stat-card"><span className="admin-stat-icon"><CheckCircle2 size={22} /></span><p>Profile</p><strong>{profileData.full_name ? 'Started' : 'Incomplete'}</strong><small>Keep your career information updated</small></article></div><div className="admin-panel"><h2>Quick actions</h2><div className="profile-actions"><button type="button" className="button button-dark" onClick={() => go('home')}>Browse jobs <ArrowRight size={17} /></button><button type="button" className="button button-outline" onClick={() => go('profile')}>Edit profile</button><button type="button" className="button button-outline" onClick={() => go('practice')}>Interview practice</button><button type="button" className="button button-outline" onClick={() => void signOut()}>Sign out</button></div></div><div className="admin-panel"><h2>Recommended opportunities</h2><p className="muted-copy">These are sample listings, not live database jobs.</p><div className="job-grid">{sampleJobs.map((job) => <article className="job-card" key={job.id}><div className="job-card-top"><div className="company-symbol"><Briefcase size={22} /></div><button type="button" className="icon-button" aria-label={savedJobs.includes(job.id) ? 'Unsave job' : 'Save job'} onClick={() => toggleSavedJob(job.id)}><Bookmark size={19} fill={savedJobs.includes(job.id) ? 'currentColor' : 'none'} /></button></div><span className="job-tag">{job.category}</span><h3>{job.title}</h3><p className="company-name">{job.company}</p><div className="job-meta"><span>{job.location}</span></div><span className="demo-label">Sample listing</span></article>)}</div></div></div></section>

  const renderRecruiterDashboard = () => <section className="subpage"><div className="section-wrap"><div className="section-heading"><p className="eyebrow">RECRUITER WORKSPACE</p><h1>Welcome, {profileData.full_name || 'Recruiter'}!</h1><p>Manage your company information and prepare to connect with qualified candidates.</p></div>{renderNotice()}<div className="admin-stats-grid"><article className="admin-stat-card"><span className="admin-stat-icon"><Building2 size={22} /></span><p>Company profile</p><strong>{profileData.company_name ? 'Added' : 'Incomplete'}</strong><small>{profileData.company_name || 'Complete your company information'}</small></article><article className="admin-stat-card"><span className="admin-stat-icon"><Briefcase size={22} /></span><p>Job postings</p><strong>—</strong><small>Job management is not connected yet</small></article><article className="admin-stat-card"><span className="admin-stat-icon"><Users size={22} /></span><p>Applicants</p><strong>—</strong><small>Candidate management is not connected yet</small></article></div><div className="admin-panel"><h2>Quick actions</h2><div className="profile-actions"><button type="button" className="button button-dark" onClick={() => go('profile')}>Manage company profile</button><button type="button" className="button button-outline" onClick={() => go('contact')}>Contact support</button><button type="button" className="button button-outline" onClick={() => void signOut()}>Sign out</button></div></div><div className="admin-panel"><h2>Recruitment management</h2><p className="muted-copy">Job creation and applicant management need to be connected to your Supabase jobs and applications tables.</p></div></div></section>

  return <div className="app-shell">
    {!isSupabaseConfigured && <div className="setup-banner"><span className="setup-dot" /> Demo mode: Connect your Supabase settings to enable account features.</div>}
    <header className="site-header"><div className="header-inner"><button type="button" className="brand" onClick={() => go('home')} aria-label="Job Hunt home"><span className="brand-mark"><Briefcase size={22} /></span><span>Job<span className="brand-light">Hunt</span></span></button><button type="button" className="menu-toggle" onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileMenuOpen}>{mobileMenuOpen ? <X size={23} /> : <Menu size={23} />}</button><nav className={`main-nav${mobileMenuOpen ? ' nav-open' : ''}`} aria-label="Main navigation"><button type="button" className="nav-link" onClick={() => go('home')}>Home</button><button type="button" className="nav-link" onClick={() => go('practice')}>Interview Practice</button><button type="button" className="nav-link" onClick={() => go('contact')}>Contact Us</button><button type="button" className="button button-dark button-small" onClick={() => openLogin('applicant')}>Sign in <ArrowRight size={16} /></button></nav></div></header>
    <main>
      {page === 'home' && <>
        <section className="hero"><div className="section-wrap hero-inner"><div className="hero-copy"><p className="eyebrow"><Sparkles size={15} /> YOUR NEXT CHAPTER STARTS HERE</p><h1>Find a job that<br /><span className="hero-highlight">moves you forward.</span></h1><p className="hero-description">Discover opportunities, showcase your skills, and take the next step in your career with Job Hunt.</p><form className="job-search" onSubmit={(e) => { e.preventDefault(); const keyword = search.trim(); if (!keyword) { showNotice('Enter a job title or keyword to search.'); return }; const matches = sampleJobs.filter((job) => `${job.title} ${job.company} ${job.location} ${job.category}`.toLowerCase().includes(keyword.toLowerCase())); showNotice(matches.length ? `Found ${matches.length} matching sample ${matches.length === 1 ? 'role' : 'roles'} below. These are demonstration listings, not live database jobs.` : 'No matching sample jobs found. Live job search will be connected to your Supabase jobs table next.', 'info'); document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }) }}><Search size={20} /><input type="search" aria-label="Job title or keyword" placeholder="Job title, skill, or keyword" value={search} onChange={(e) => setSearch(e.target.value)} /><button type="submit" className="button button-dark">Find jobs <ArrowRight size={16} /></button></form>{renderNotice()}<div className="hero-proof"><span><CheckCircle2 size={16} /> Career opportunities</span><span><CheckCircle2 size={16} /> Interview preparation</span></div></div><div className="hero-art" aria-label="Career illustration"><div className="art-sun" /><div className="art-window"><div className="window-grid"><span /><span /><span /><span /></div></div><div className="art-plant"><span /><span /><span /><span /></div><div className="art-person"><div className="person-hair" /><div className="person-head" /><div className="person-neck" /><div className="person-body" /><div className="person-arm" /><div className="person-laptop"><Briefcase size={30} /></div></div><div className="floating-card card-match"><span className="match-icon"><CheckCircle2 size={19} /></span><span><strong>New possibilities</strong><small>Your next step starts here</small></span></div><div className="floating-card card-role"><span className="role-icon"><Briefcase size={18} /></span><span><strong>Career growth</strong><small>One step at a time</small></span></div></div></div></section>
        <section className="trust-strip"><div className="section-wrap trust-inner"><span>Built for your next career move</span><div className="trust-item"><Search size={18} /> Discover</div><div className="trust-item"><FileText size={18} /> Prepare</div><div className="trust-item"><GraduationCap size={18} /> Grow</div></div></section>
        <section className="jobs-section" id="jobs"><div className="section-wrap"><div className="section-heading"><p className="eyebrow">YOUR CAREER STARTS HERE</p><h2>Explore career possibilities</h2><p>Discover example roles and start planning your next move. Live listings will come from your jobs database.</p></div><div className="job-grid">{sampleJobs.filter((job) => !search.trim() || `${job.title} ${job.company} ${job.location} ${job.category}`.toLowerCase().includes(search.trim().toLowerCase())).map((job) => <article className="job-card" key={job.id}><div className="job-card-top"><div className="company-symbol">{job.icon === 'code' ? <Briefcase size={22} /> : job.icon === 'marketing' ? <Sparkles size={22} /> : <Building2 size={22} />}</div><button type="button" className="icon-button" aria-label={savedJobs.includes(job.id) ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`} onClick={() => toggleSavedJob(job.id)}><Bookmark size={19} fill={savedJobs.includes(job.id) ? 'currentColor' : 'none'} /></button></div><span className="job-tag">{job.category}</span><h3>{job.title}</h3><p className="company-name">{job.company}</p><div className="job-meta"><span>{job.location}</span></div><div className="job-card-bottom"><span className="demo-label">Sample listing</span><button type="button" className="round-arrow" aria-label={`Learn about ${job.title}`} onClick={() => showNotice('These are demonstration jobs. Live job details and applications will be connected to Supabase in the next development stage.')}><ArrowRight size={18} /></button></div></article>)}</div><div className="section-footer"><p><Bookmark size={16} /> Saved in this session: {savedJobs.length}</p><button type="button" className="button button-outline" onClick={() => showNotice('The live jobs directory is not connected yet. These cards are examples only.')}>Explore all jobs <ArrowRight size={16} /></button></div>{renderNotice()}</div></section>
        <section className="practice-promo"><div className="section-wrap practice-promo-inner"><div><span className="practice-icon"><MessageCircle size={25} /></span><p className="eyebrow">INTERVIEW PRACTICE LAB</p><h2>Prepare today. Shine tomorrow.</h2><p>Practise common interview questions, organize your thoughts, and build confidence before your next interview.</p><button type="button" className="button button-dark" onClick={() => go('practice')}>Start practising <ArrowRight size={17} /></button></div><div className="practice-decoration" aria-hidden="true"><div className="practice-orbit" /><div className="practice-bubble"><MessageCircle size={34} /><span>You've got this!</span></div><div className="practice-bubble bubble-secondary"><CheckCircle2 size={24} /><span>Keep growing</span></div></div></div></section>
        <section className="bottom-cta"><div className="section-wrap bottom-cta-inner"><div><p className="eyebrow">READY FOR WHAT'S NEXT?</p><h2>Your next opportunity starts with one step.</h2><p>Sign in and get ready for your next career move.</p></div><button type="button" className="button button-light" onClick={() => openLogin('applicant')}>Get started <ArrowRight size={17} /></button></div></section>
      </>}
      {page === 'login' && renderLogin()}{page === 'register' && renderRegister()}{page === 'admin' && renderLogin()}{page === 'admin-dashboard' && renderAdminDashboard()}{page === 'profile' && renderProfile()}{page === 'applicant-dashboard' && renderApplicantDashboard()}{page === 'recruiter-dashboard' && renderRecruiterDashboard()}
      {page === 'forgot' && <section className="subpage"><button type="button" className="back-link" onClick={() => go('login')}><ChevronRight size={16} className="back-chevron" /> Back to sign in</button><div className="simple-form-wrap"><div className="auth-card recovery-card"><div className="auth-mark"><Mail size={27} /></div><p className="eyebrow">ACCOUNT RECOVERY</p><h1>Forgot your password?</h1><p className="muted-copy">Enter your account email address and we'll request a password recovery email through Supabase.</p><form onSubmit={handleForgotPassword}><label htmlFor="recovery-email">Email address</label><input id="recovery-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required /><button type="submit" className="button button-dark full-width" disabled={loading}>{loading ? 'Sending request...' : 'Send recovery email'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}<div className="recovery-help"><ShieldCheck size={18} /> Check your inbox and spam folder after requesting a recovery email.</div><p className="auth-footnote">Remember your password? <button type="button" className="inline-link" onClick={() => go('login')}>Back to sign in</button></p></div></div></section>}
      {page === 'practice' && <section className="subpage practice-page"><div className="section-wrap"><div className="practice-page-heading"><p className="eyebrow"><Sparkles size={15} /> INTERVIEW PRACTICE LAB</p><h1>Practise today. Shine tomorrow.</h1><p>Work through common interview questions at your own pace. Think through your answers before your next interview.</p></div><div className="practice-workspace"><div className="question-list"><p className="eyebrow">PRACTICE QUESTIONS</p>{practiceQuestions.map((item, index) => <button type="button" key={item.question} className={`question-choice${questionIndex === index ? ' active' : ''}`} onClick={() => { setQuestionIndex(index); setPracticeAnswer(''); clearNotice() }}><span className="question-number">{`0${index + 1}`}</span><span>{item.question}</span>{questionIndex === index && <ChevronRight size={17} />}</button>)}</div><div className="answer-panel"><div className="answer-panel-top"><span>QUESTION {questionIndex + 1} OF {practiceQuestions.length}</span><span>{Math.round(((questionIndex + 1) / practiceQuestions.length) * 100)}% through</span></div><div className="practice-progress"><span style={{ width: `${((questionIndex + 1) / practiceQuestions.length) * 100}%` }} /></div><h2>{practiceQuestions[questionIndex].question}</h2><p className="answer-tips"><Sparkles size={17} /> {practiceQuestions[questionIndex].tip}</p><textarea id="practice-answer" aria-label="Your answer" rows={7} placeholder="Write your answer here. Try using a real example from your experience..." value={practiceAnswer} onChange={(e) => setPracticeAnswer(e.target.value)} /><div className="practice-actions"><button type="button" className="button button-outline" onClick={() => { setQuestionIndex((current) => Math.max(0, current - 1)); setPracticeAnswer(''); clearNotice() }} disabled={questionIndex === 0}>Previous</button><button type="button" className="button button-dark" onClick={() => { if (questionIndex < practiceQuestions.length - 1) { setQuestionIndex((current) => current + 1); setPracticeAnswer(''); clearNotice() } else showNotice('You have reached the end of the practice questions. Review your answers and keep practising!', 'success') }}>{questionIndex === practiceQuestions.length - 1 ? 'Finish practice' : 'Next question'} <ArrowRight size={17} /></button></div>{renderNotice()}<p className="practice-save-note">Your answers currently stay in this browser session and aren't saved to your account.</p></div></div></div></section>}
      {page === 'contact' && <section className="subpage contact-page"><div className="section-wrap"><div className="section-heading"><p className="eyebrow">WE'RE HERE TO HELP</p><h1>Let's start a conversation.</h1><p>Have a question, feedback, or suggestion? Send our team a message using the form below.</p></div><div className="contact-layout"><div className="contact-detail"><span className="practice-icon"><MessageCircle size={25} /></span><h2>Let's talk</h2><p>We'd love to hear from you. Tell us how we can help improve your Job Hunt experience.</p><div className="contact-detail-item"><Mail size={19} /><span>Send us a message through the contact form.</span></div><div className="contact-detail-item"><ShieldCheck size={19} /><span>Your message will be stored in our contact messages table.</span></div><div className="admin-entry"><p>Authorized personnel only</p><button type="button" className="button button-outline" onClick={() => openLogin('admin')}><ShieldCheck size={17} /> Admin</button></div></div><div className="contact-card"><h2>Send a message</h2><p className="muted-copy">Fill in the details and our team can review your message.</p><form onSubmit={handleContact}><label htmlFor="contact-name">Full name</label><input id="contact-name" name="name" type="text" placeholder="Your name" autoComplete="name" required /><label htmlFor="contact-email">Email address</label><input id="contact-email" name="email" type="email" placeholder="you@example.com" required /><label htmlFor="contact-subject">Subject</label><input id="contact-subject" name="subject" type="text" placeholder="How can we help?" required /><label htmlFor="contact-message">Message</label><textarea id="contact-message" name="message" rows={5} placeholder="Write your message..." required /><button type="submit" className="button button-dark full-width" disabled={loading}>{loading ? 'Sending...' : 'Send message'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}</div></div></div></section>}
    </main>
    <footer className="site-footer"><div className="section-wrap footer-main"><div className="footer-brand"><button type="button" className="brand" onClick={() => go('home')}><span className="brand-mark"><Briefcase size={21} /></span><span>Job<span className="brand-light">Hunt</span></span></button><p>Helping you take the next step in your career.</p></div><div className="footer-links"><p className="eyebrow">EXPLORE</p><button type="button" onClick={() => go('home')}>Home</button><button type="button" onClick={() => go('practice')}>Interview Practice</button><button type="button" onClick={() => go('contact')}>Contact Us</button></div><div className="footer-contact"><p className="eyebrow">GET IN TOUCH</p><p>Questions or feedback?</p><button type="button" className="inline-link" onClick={() => go('contact')}>Contact our team <ArrowRight size={15} /></button></div><div className="footer-bottom"><p>© {new Date().getFullYear()} Job Hunt. All rights reserved.</p><p>Built to support your career journey.</p></div></div></footer>
  </div>
}

export default App
