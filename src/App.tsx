import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight, Bookmark, Briefcase, Building2, CheckCircle2, ChevronRight,
  FileText, GraduationCap, LockKeyhole, Mail, Menu, MessageCircle, Search,
  ShieldCheck, Sparkles, Users, X, Pencil, Trash2, Plus,
} from 'lucide-react'
import { supabase, isSupabaseConfigured } from './lib/supabase'
import './styles.css'

type Page = 'home' | 'login' | 'register' | 'forgot' | 'practice' | 'contact' | 'admin' | 'admin-dashboard' | 'profile' | 'applicant-dashboard' | 'recruiter-dashboard'
type Role = 'applicant' | 'recruiter' | 'admin'
type NoticeType = 'success' | 'error' | 'info'
type JobRecord = { id: string; recruiter_id: string; title: string; company: string; description: string; location: string | null; salary_min: number | null; salary_max: number | null; deadline: string | null; status: string; created_at: string; updated_at: string }
type ResumeRecord = { id: string; employee_id: string; file_name: string; storage_path: string; created_at: string }

const practiceQuestions = [
  { question: 'Tell me about yourself.', tip: 'Briefly describe your background, relevant skills, achievements, and career goals.' },
  { question: 'Why do you want this job?', tip: 'Connect your skills and interests to the role and explain how you could contribute.' },
  { question: 'What are your greatest strengths?', tip: 'Choose two or three strengths relevant to the job and support them with examples.' },
  { question: 'Describe a challenge you overcame.', tip: 'Explain the situation, the action you took, and the result you achieved.' },
]

const sampleJobs = [
  { id: 'job-1', title: 'Frontend Developer', company: 'Technology & Software', location: 'Dhaka, Bangladesh', category: 'Technology', icon: 'code', description: 'Build responsive, accessible user interfaces using React, TypeScript, and modern frontend tools.' },
  { id: 'job-2', title: 'Digital Marketing Executive', company: 'Marketing & Communications', location: 'Dhaka, Bangladesh', category: 'Marketing', icon: 'marketing', description: 'Plan digital campaigns, manage social media channels, and measure marketing performance.' },
  { id: 'job-3', title: 'Junior Business Analyst', company: 'Business & Consulting', location: 'Remote / Bangladesh', category: 'Business', icon: 'business', description: 'Support business research, document requirements, and help teams make data-informed decisions.' },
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
  const [recruiterJobs, setRecruiterJobs] = useState<JobRecord[]>([])
  const [publicJobs, setPublicJobs] = useState<JobRecord[]>([])
  const [jobEditor, setJobEditor] = useState<JobRecord | null>(null)
  const [jobFormOpen, setJobFormOpen] = useState(false)
  const [jobsLoading, setJobsLoading] = useState(false)
  const [jobSaving, setJobSaving] = useState(false)
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null)
  const [appliedJobIds, setAppliedJobIds] = useState<string[]>([])
  const [applicationCount, setApplicationCount] = useState(0)
  const [applicationRecords, setApplicationRecords] = useState<any[]>([])
const [savedJobRecords, setSavedJobRecords] = useState<any[]>([])
const [loadingApplicantData, setLoadingApplicantData] = useState(false)
const [savingJobId, setSavingJobId] = useState<string | null>(null)
const [recruiterApplications, setRecruiterApplications] = useState<any[]>([])
const [recruiterApplicantsLoading, setRecruiterApplicantsLoading] = useState(false)
const [applicantResumes, setApplicantResumes] = useState<ResumeRecord[]>([])
const [resumeMode, setResumeMode] = useState<'keep' | 'replace'>('keep')
const [resumeUpdateOpen, setResumeUpdateOpen] = useState(false)
const [resumeUploading, setResumeUploading] = useState(false)
const [resumeDeleting, setResumeDeleting] = useState(false)
const [resumeOpeningId, setResumeOpeningId] = useState<string | null>(null)


 useEffect(() => {
  let cancelled = false

  const fetchPublishedJobs = async () => {
    if (!supabase) return

    const { data, error } = await supabase
      .from('jobs')
      .select('*')
      .in('status', ['published', 'open', 'active'])
      .order('created_at', { ascending: false })

    if (!cancelled && !error) {
      setPublicJobs((data ?? []) as JobRecord[])
    }
  }

  void fetchPublishedJobs()

  return () => {
    cancelled = true
  }
}, [])



useEffect(() => {
  const client = supabase

  if (page !== 'applicant-dashboard' || !client) return

  let cancelled = false

  const loadApplicantData = async () => {
    setLoadingApplicantData(true)

    try {
      const {
        data: { user },
        error: userError,
      } = await client.auth.getUser()

      if (userError) throw userError

      if (!user) {
        if (!cancelled) {
          setApplicationRecords([])
          setAppliedJobIds([])
          setApplicationCount(0)
          setSavedJobRecords([])
          setSavedJobs([])
        }
        return
      }

      const [applicationsResult, savedJobsResult, resumeResult] = await Promise.all([
        client
          .from('applications')
          .select(`
            id,
            job_id,
            status,
            applied_at,
            jobs (
              title,
              company,
              location
            )
          `)
          .eq('employee_id', user.id)
          .order('applied_at', { ascending: false }),

        client
          .from('saved_jobs')
          .select(`
            job_id,
            created_at,
            jobs (
              title,
              company,
              location,
              status
            )
          `)
          .eq('employee_id', user.id)
          .order('created_at', { ascending: false }),
        client
          .from('resumes')
          .select('id, employee_id, file_name, storage_path, created_at')
          .eq('employee_id', user.id)
          .order('created_at', { ascending: false }),
      ])

      if (cancelled) return

      if (applicationsResult.error) {
        throw new Error(
          `Could not load applications: ${applicationsResult.error.message}`,
        )
      }

      if (savedJobsResult.error) {
        throw new Error(
          `Could not load saved jobs: ${savedJobsResult.error.message}`,
        )
      }
      if (resumeResult.error) {
        throw new Error(`Could not load your resume: ${resumeResult.error.message}`)
      }

      const applications = applicationsResult.data ?? []
      const saved = savedJobsResult.data ?? []

      setApplicationRecords(applications)
      setAppliedJobIds(applications.map((item) => item.job_id))
      setApplicationCount(applications.length)

      setSavedJobRecords(saved)
      setSavedJobs(saved.map((item) => item.job_id))
      setApplicantResumes((resumeResult.data ?? []) as ResumeRecord[])
    } catch (error) {
      if (cancelled) return

      const message =
        error instanceof Error ? error.message : 'An unexpected error occurred.'

      showNotice(message, 'error')
    } finally {
      if (!cancelled) {
        setLoadingApplicantData(false)
      }
    }
  }

  void loadApplicantData()

  return () => {
    cancelled = true
  }
}, [page])


useEffect(() => {
  const client = supabase

  if (page !== 'recruiter-dashboard' || !client) return

  let cancelled = false

  const loadRecruiterApplications = async () => {
    setRecruiterApplicantsLoading(true)

    try {
      const {
        data: { user },
        error: userError,
      } = await client.auth.getUser()

      if (userError) throw userError

      if (!user) {
        if (!cancelled) setRecruiterApplications([])
        return
      }

      const { data: applications, error } = await client
        .from('applications')
        .select(`
          id,
          job_id,
          employee_id,
          resume_id,
          status,
          applied_at,
          jobs!inner (
            id,
            title,
            recruiter_id
          )
        `)
        .eq('jobs.recruiter_id', user.id)
        .order('applied_at', { ascending: false })

      if (error) throw error

      if (cancelled) return

      const applicationRows = applications ?? []
      const applicantIds = [
        ...new Set(applicationRows.map((item) => item.employee_id)),
      ]

      let profiles: any[] = []

      if (applicantIds.length > 0) {
        const { data, error: profileError } = await client
          .from('profiles')
          .select('id, full_name, phone, location, headline, skills, experience')
          .in('id', applicantIds)

        if (profileError) throw profileError

        profiles = data ?? []
      }

      if (cancelled) return

      const resumeIds = [
        ...new Set(applicationRows.map((item) => item.resume_id).filter(Boolean)),
      ]
      let resumes: ResumeRecord[] = []
      if (resumeIds.length > 0) {
        const { data, error: resumeError } = await client
          .from('resumes')
          .select('id, employee_id, file_name, storage_path, created_at')
          .in('id', resumeIds)
        if (resumeError) throw resumeError
        resumes = (data ?? []) as ResumeRecord[]
      }

      const profileById = new Map(
        profiles.map((profile) => [profile.id, profile]),
      )
      const resumeById = new Map(resumes.map((resume) => [resume.id, resume]))

      setRecruiterApplications(
        applicationRows.map((application) => ({
          ...application,
          applicant: profileById.get(application.employee_id) ?? null,
          resume: application.resume_id ? resumeById.get(application.resume_id) ?? null : null,
          job: Array.isArray(application.jobs)
            ? application.jobs[0]
            : application.jobs,
        })),
      )
    } catch (error) {
      if (cancelled) return

      const message =
        error instanceof Error
          ? error.message
          : 'Could not load recruiter applications.'

      showNotice(message, 'error')
    } finally {
      if (!cancelled) {
        setRecruiterApplicantsLoading(false)
      }
    }
  }

  void loadRecruiterApplications()

  return () => {
    cancelled = true
  }
}, [page])


  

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

  const loadRecruiterJobs = async () => {
    if (!supabase) { showNotice('Supabase is not configured.', 'error'); return }
    setJobsLoading(true)
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError || !user) { showNotice('Please sign in again to manage your jobs.', 'error'); return }
      const { data, error } = await supabase.from('jobs').select('*').eq('recruiter_id', user.id).order('created_at', { ascending: false })
      if (error) { showNotice(`Your jobs could not be loaded: ${error.message}`, 'error'); return }
      setRecruiterJobs((data ?? []) as JobRecord[])
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Unable to load your job listings.', 'error')
    } finally { setJobsLoading(false) }
  }

  const openNewJobForm = () => {
    setJobEditor(null)
    setJobFormOpen(true)
    clearNotice()
  }

  
  const handleSaveJob = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    clearNotice()

    // Capture the form before any asynchronous requests.
    const formElement = e.currentTarget
    const form = new FormData(formElement)

    if (!supabase) {
      showNotice('Supabase is not configured.', 'error')
      return
    }

    setJobSaving(true)

    try {
      const title = String(form.get('title') ?? '').trim()
      const company = String(form.get('company') ?? '').trim()
      const description = String(form.get('description') ?? '').trim()
      const location = String(form.get('location') ?? '').trim()
      const salaryMinText = String(form.get('salary_min') ?? '').trim()
      const salaryMaxText = String(form.get('salary_max') ?? '').trim()
      const deadline = String(form.get('deadline') ?? '').trim()
      const status = String(form.get('status') ?? 'draft')

      if (!title || !company || !description) {
        showNotice('Job title, company, and description are required.', 'error')
        return
      }

      const salaryMin = salaryMinText ? Number(salaryMinText) : null
      const salaryMax = salaryMaxText ? Number(salaryMaxText) : null

      if (
        (salaryMin !== null && (!Number.isFinite(salaryMin) || salaryMin < 0)) ||
        (salaryMax !== null && (!Number.isFinite(salaryMax) || salaryMax < 0))
      ) {
        showNotice('Please enter valid non-negative salary amounts.', 'error')
        return
      }

      if (
        salaryMin !== null &&
        salaryMax !== null &&
        salaryMax < salaryMin
      ) {
        showNotice('Maximum salary cannot be lower than minimum salary.', 'error')
        return
      }

      const { data: { user }, error: userError } =
        await supabase.auth.getUser()

      if (userError || !user) {
        showNotice('Your session has expired. Please sign in again.', 'error')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle()

      if (profileError) {
        showNotice(`Could not verify recruiter role: ${profileError.message}`, 'error')
        return
      }

      if (profile?.role !== 'recruiter') {
        showNotice('Only authenticated recruiter accounts can post jobs.', 'error')
        return
      }

      const payload = {
        recruiter_id: user.id,
        title,
        company,
        description,
        location: location || null,
        salary_min: salaryMin,
        salary_max: salaryMax,
        deadline: deadline || null,
        status: status === 'published' ? 'active' : status === 'closed' ? 'closed' : 'draft',
        updated_at: new Date().toISOString(),
      }

      const result = jobEditor
        ? await supabase
            .from('jobs')
            .update(payload)
            .eq('id', jobEditor.id)
            .eq('recruiter_id', user.id)
            .select('*')
            .single()
        : await supabase
            .from('jobs')
            .insert(payload)
            .select('*')
            .single()

      if (result.error) {
        console.error('Job save failed:', result.error)
        showNotice(`Job could not be saved: ${result.error.message}`, 'error')
        return
      }

      if (!result.data) {
        showNotice('No saved job was returned by Supabase.', 'error')
        return
      }

      setJobFormOpen(false)
      setJobEditor(null)

      showNotice(
  status === 'published' || status === 'active'
    ? 'Job published successfully.'
    : status === 'closed'
      ? 'Job closed successfully.'
      : 'Job saved as a draft.',
  'success',
)

      await loadRecruiterJobs()
    } catch (error) {
      console.error('Unexpected job save error:', error)
      showNotice(
        error instanceof Error
          ? `Could not save job: ${error.message}`
          : 'An unexpected error occurred while saving the job.',
        'error',
      )
    } finally {
      setJobSaving(false)
    }
  }


const handleResumeUpload = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  clearNotice()
  const client = supabase
  if (!client) {
    showNotice('Supabase is not configured.', 'error')
    return
  }
  const form = event.currentTarget
  const fileInput = form.elements.namedItem('resumeFile') as HTMLInputElement | null
  const file = fileInput?.files?.[0]
  if (!file) {
    showNotice('Choose a PDF resume to upload.', 'error')
    return
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    showNotice('Please upload a PDF file.', 'error')
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    showNotice('Your resume must be 10 MB or smaller.', 'error')
    return
  }
  setResumeUploading(true)
  try {
    const { data: { user }, error: userError } = await client.auth.getUser()
    if (userError || !user) {
      showNotice('Please sign in again to upload your resume.', 'error')
      return
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const storagePath = `${user.id}/${Date.now()}-${safeName}`
    const { error: uploadError } = await client.storage
      .from('resumes')
      .upload(storagePath, file, { contentType: 'application/pdf', upsert: false })
    if (uploadError) throw uploadError

    const { data: savedResume, error: insertError } = await client
      .from('resumes')
      .insert({
        employee_id: user.id,
        file_name: file.name,
        storage_path: storagePath,
      })
      .select('id, employee_id, file_name, storage_path, created_at')
      .single()

    if (insertError || !savedResume) {
      await client.storage.from('resumes').remove([storagePath])
      throw insertError ?? new Error('Resume metadata was not returned.')
    }
    const uploadedResume = savedResume as ResumeRecord
    let retainedOldResumes: ResumeRecord[] = []

    if (resumeMode === 'replace' && applicantResumes.length > 0) {
      const oldIds = applicantResumes.map((resume) => resume.id)
      const { data: linkedApplications, error: linkedError } = await client
        .from('applications')
        .select('resume_id')
        .eq('employee_id', user.id)
        .in('resume_id', oldIds)
      if (linkedError) throw linkedError
      const linkedIds = new Set((linkedApplications ?? []).map((application) => application.resume_id).filter(Boolean))
      retainedOldResumes = applicantResumes.filter((resume) => linkedIds.has(resume.id))
      const removableResumes = applicantResumes.filter((resume) => !linkedIds.has(resume.id))

      for (const oldResume of removableResumes) {
        const { error: removeError } = await client.storage.from('resumes').remove([oldResume.storage_path])
        if (removeError) throw removeError
        const { error: rowDeleteError } = await client.from('resumes').delete().eq('id', oldResume.id).eq('employee_id', user.id)
        if (rowDeleteError) throw rowDeleteError
      }
    } else if (resumeMode === 'keep') {
      retainedOldResumes = applicantResumes
    }

    setApplicantResumes([uploadedResume, ...retainedOldResumes.filter((resume) => resume.id !== uploadedResume.id)])
    form.reset()
    setResumeUpdateOpen(false)
    showNotice(
      resumeMode === 'keep'
        ? 'Resume added. Your existing resume has been kept, and the new resume will be attached to future applications.'
        : retainedOldResumes.length > 0
          ? 'Resume updated. The new resume is now current; older resumes attached to submitted applications were kept for recruiter access.'
          : 'Resume replaced successfully. The new resume will be attached to future applications.',
      'success',
    )
  } catch (error) {
    showNotice(`Resume upload failed: ${error instanceof Error ? error.message : 'Unexpected error.'}`, 'error')
  } finally {
    setResumeUploading(false)
  }
}

const handleDeleteResume = async (resumeToDelete: ResumeRecord) => {
  const client = supabase
  if (!client) return
  if (!window.confirm(`Delete \"${resumeToDelete.file_name}\"?`)) return
  setResumeDeleting(true)
  try {
    const { data: { user }, error: userError } = await client.auth.getUser()
    if (userError || !user) throw new Error('Please sign in again.')
    const { data: linkedApplications, error: linkedError } = await client
      .from('applications')
      .select('id')
      .eq('employee_id', user.id)
      .eq('resume_id', resumeToDelete.id)
      .limit(1)
    if (linkedError) throw linkedError
    if ((linkedApplications ?? []).length > 0) {
      throw new Error('This resume is attached to a submitted application, so it cannot be deleted without removing the resume from that application.')
    }
    const { error: deleteFileError } = await client.storage.from('resumes').remove([resumeToDelete.storage_path])
    if (deleteFileError) throw deleteFileError
    const { error: deleteRowError } = await client.from('resumes').delete().eq('id', resumeToDelete.id).eq('employee_id', user.id)
    if (deleteRowError) throw deleteRowError
    setApplicantResumes((current) => current.filter((resume) => resume.id !== resumeToDelete.id))
    if (applicantResumes.length <= 1) setResumeUpdateOpen(false)
    showNotice('Resume deleted.', 'success')
  } catch (error) {
    showNotice(`Could not delete resume: ${error instanceof Error ? error.message : 'Unexpected error.'}`, 'error')
  } finally {
    setResumeDeleting(false)
  }
}

const handleOpenResume = async (resume: ResumeRecord | null | undefined) => {
  const client = supabase
  if (!client || !resume) {
    showNotice('No resume was attached to this application.', 'info')
    return
  }
  setResumeOpeningId(resume.id)
  try {
    // RLS must authorize this row and its storage object before a signed URL is created.
    const { data: authorizedResume, error: readError } = await client
      .from('resumes')
      .select('id, employee_id, file_name, storage_path, created_at')
      .eq('id', resume.id)
      .maybeSingle()
    if (readError) throw readError
    if (!authorizedResume) throw new Error('You are not authorized to view this resume.')
    const { data, error } = await client.storage
      .from('resumes')
      .createSignedUrl(authorizedResume.storage_path, 60)
    if (error) throw error
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  } catch (error) {
    showNotice(`Could not open resume: ${error instanceof Error ? error.message : 'Unexpected error.'}`, 'error')
  } finally {
    setResumeOpeningId(null)
  }
}

const handleApplyJob = async (job: JobRecord) => {
  if (!supabase) {
    showNotice('Supabase is not configured.', 'error')
    return
  }

  setApplyingJobId(job.id)
  clearNotice()

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      setRole('applicant')
      go('login')
      showNotice('Please sign in as an applicant before applying.', 'info')
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    if (profileError) {
      showNotice(
        `Could not verify your account: ${profileError.message}`,
        'error',
      )
      return
    }

    if (profile?.role !== 'employee') {
      showNotice(
        'Only applicant accounts can apply for jobs. Please sign in with an applicant account.',
        'error',
      )
      return
    }

    if (!['active', 'open', 'published'].includes(job.status)) {
      showNotice('This job is not currently accepting applications.', 'error')
      return
    }

    // Check whether this applicant has already applied.
    const { data: existing, error: existingError } = await supabase
      .from('applications')
      .select('id')
      .eq('job_id', job.id)
      .eq('employee_id', user.id)
      .maybeSingle()

    if (existingError) {
      showNotice(
        `Could not check your previous application: ${existingError.message}`,
        'error',
      )
      return
    }

    if (existing) {
      setAppliedJobIds((current) =>
        current.includes(job.id) ? current : [...current, job.id],
      )
      showNotice('You have already applied for this job.', 'info')
      return
    }

    // Attach the applicant's latest resume, if one has been uploaded.
    const { data: resume, error: resumeError } = await supabase
      .from('resumes')
      .select('id')
      .eq('employee_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (resumeError) {
      showNotice(`Could not check your resume: ${resumeError.message}`, 'error')
      return
    }

    const { error: insertError } = await supabase
      .from('applications')
      .insert({
        job_id: job.id,
        employee_id: user.id,
        resume_id: resume?.id ?? null,
        status: 'submitted',
      })

    if (insertError) {
      console.error('Application submission failed:', insertError)
      showNotice(
        `Your application could not be submitted: ${insertError.message}`,
        'error',
      )
      return
    }

    setAppliedJobIds((current) =>
      current.includes(job.id) ? current : [...current, job.id],
    )
    setApplicationCount((current) => current + 1)
    showNotice(`Your application for ${job.title} was submitted successfully!`, 'success')
  } catch (error) {
    console.error('Unexpected application error:', error)
    showNotice(
      error instanceof Error
        ? `Application failed: ${error.message}`
        : 'An unexpected error occurred. Please try again.',
      'error',
    )
  } finally {
    setApplyingJobId(null)
  }
}



  const handleDeleteJob = async (job: JobRecord) => {
    if (!supabase) { showNotice('Supabase is not configured.', 'error'); return }
    if (!window.confirm(`Delete “${job.title}”? This cannot be undone.`)) return
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError || !user) { showNotice('Please sign in again.', 'error'); return }
      const { error } = await supabase.from('jobs').delete().eq('id', job.id).eq('recruiter_id', user.id)
      if (error) { showNotice(`Job could not be deleted: ${error.message}`, 'error'); return }
      setRecruiterJobs((current) => current.filter((item) => item.id !== job.id))
      showNotice('Job deleted.', 'success')
    } catch { showNotice('Unable to delete this job. Please try again.', 'error') }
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
      else if (savedRole === 'recruiter') { setPage('recruiter-dashboard'); await loadRecruiterJobs() }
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
      else if (profile.role === 'recruiter') { setPage('recruiter-dashboard'); await loadRecruiterJobs() }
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
  const toggleSavedJob = async (jobId: string) => {
  const client = supabase

  if (!client) {
    showNotice('Database is not configured.', 'error')
    return
  }

  if (savingJobId) return

  setSavingJobId(jobId)

  try {
    const {
      data: { user },
      error: userError,
    } = await client.auth.getUser()

    if (userError || !user) {
      showNotice('Please sign in to save jobs.', 'error')
      return
    }

    const alreadySaved = savedJobs.includes(jobId)

    if (alreadySaved) {
      const { error } = await client
        .from('saved_jobs')
        .delete()
        .eq('employee_id', user.id)
        .eq('job_id', jobId)

      if (error) throw error

      setSavedJobs((current) =>
        current.filter((id) => id !== jobId),
      )

      setSavedJobRecords((current) =>
        current.filter((item) => item.job_id !== jobId),
      )

      showNotice('Job removed from your saved list.', 'success')
    } else {
      const { error } = await client
        .from('saved_jobs')
        .insert({
          employee_id: user.id,
          job_id: jobId,
        })

      if (error) {
        if (error.code === '23505') {
          showNotice('This job is already saved.', 'info')
          return
        }

        throw error
      }

      setSavedJobs((current) =>
        current.includes(jobId) ? current : [...current, jobId],
      )

      showNotice('Job saved successfully.', 'success')
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'An unexpected error occurred.'

    showNotice(`Could not update saved jobs: ${message}`, 'error')
  } finally {
    setSavingJobId(null)
  }
}
  const renderNotice = () => notice ? <p className="inline-notice" role="status" aria-live="polite" data-type={noticeType}>{notice}</p> : null

  const renderLogin = () => <section className="subpage"><button type="button" className="back-link" onClick={() => go('home')}><ChevronRight size={16} className="back-chevron" /> Back to home</button><div className="auth-layout"><aside className="auth-aside"><p className="eyebrow"><Sparkles size={15} /> YOUR NEXT CHAPTER</p><h2>Every great career starts with a <em>first step.</em></h2><p>Sign in to continue your journey, prepare for interviews, and explore opportunities with Job Hunt.</p><div className="aside-note"><ShieldCheck size={22} /><div><strong>Your account, your journey</strong><p>Account access is verified through Supabase authentication.</p></div></div></aside><div className="auth-card"><div className="auth-mark">{role === 'admin' ? <ShieldCheck size={27} /> : <LockKeyhole size={27} />}</div><p className="eyebrow">{role === 'admin' ? 'RESTRICTED ACCESS' : 'WELCOME BACK'}</p><h1>{role === 'admin' ? 'Administrator login' : role === 'recruiter' ? 'Recruiter login' : 'Sign in to Job Hunt'}</h1><p className="muted-copy">{role === 'admin' ? 'Sign in using an authorized administrator account.' : role === 'recruiter' ? 'Sign in to manage your recruitment activities.' : 'Access your account and continue your career journey.'}</p>{role !== 'admin' && <div className="role-switch"><button type="button" className={role === 'applicant' ? 'active' : ''} onClick={() => { setRole('applicant'); clearNotice() }}><Users size={17} /> Applicant</button><button type="button" className={role === 'recruiter' ? 'active' : ''} onClick={() => { setRole('recruiter'); clearNotice() }}><Building2 size={17} /> Recruiter</button></div>}<form onSubmit={handleLogin}><label htmlFor="login-email">Email address</label><input id="login-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required /><div className="label-row"><label htmlFor="login-password">Password</label><button type="button" className="inline-link" onClick={() => go('forgot')}>Forgot password?</button></div><input id="login-password" name="password" type="password" placeholder="Enter your password" autoComplete="current-password" required minLength={6} /><button className="button button-dark full-width" type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}{role === 'admin' ? <p className="auth-footnote"><button type="button" className="inline-link" onClick={() => { setRole('applicant'); go('contact') }}>Back to Contact Us</button></p> : <p className="auth-footnote">New to Job Hunt? <button type="button" className="inline-link" onClick={() => go('register')}>Create an account</button></p>}<div className="auth-security"><ShieldCheck size={16} /> Your sign-in is handled by Supabase Auth.</div></div></div></section>

  const renderRegister = () => <section className="subpage"><button type="button" className="back-link" onClick={() => go('login')}><ChevronRight size={16} className="back-chevron" /> Back to sign in</button><div className="auth-layout"><aside className="auth-aside"><p className="eyebrow"><Sparkles size={15} /> START YOUR JOURNEY</p><h2>Create your account and take the <em>next step.</em></h2><p>Join Job Hunt to explore opportunities or connect with candidates. Verify your email once, then sign in normally on future visits.</p><div className="aside-note"><ShieldCheck size={22} /><div><strong>Email verification protects your account</strong><p>We will ask you to verify your email when you register for the first time.</p></div></div></aside><div className="auth-card"><div className="auth-mark"><Users size={27} /></div><p className="eyebrow">CREATE YOUR ACCOUNT</p><h1>{role === 'recruiter' ? 'Recruiter registration' : 'Applicant registration'}</h1><p className="muted-copy">Choose your account type and enter your details below.</p><div className="role-switch"><button type="button" className={role === 'applicant' ? 'active' : ''} onClick={() => { setRole('applicant'); clearNotice() }}><Users size={17} /> Applicant</button><button type="button" className={role === 'recruiter' ? 'active' : ''} onClick={() => { setRole('recruiter'); clearNotice() }}><Building2 size={17} /> Recruiter</button></div><form onSubmit={handleRegister}><label htmlFor="register-full-name">Full name</label><input id="register-full-name" name="fullName" type="text" placeholder="Your full name" autoComplete="name" minLength={2} maxLength={100} required /><label htmlFor="register-email">Email address</label><input id="register-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required /><label htmlFor="register-password">Password</label><input id="register-password" name="password" type="password" placeholder="At least 8 characters" autoComplete="new-password" minLength={8} required /><label htmlFor="register-confirm-password">Confirm password</label><input id="register-confirm-password" name="confirmPassword" type="password" placeholder="Enter the password again" autoComplete="new-password" minLength={8} required /><button className="button button-dark full-width" type="submit" disabled={loading}>{loading ? 'Creating account...' : 'Create account'} {!loading && <ArrowRight size={17} />}</button></form>{renderNotice()}<p className="auth-footnote">Already registered? <button type="button" className="inline-link" onClick={() => go('login')}>Sign in</button></p><div className="auth-security"><ShieldCheck size={16} /> Your password is handled securely by Supabase Auth.</div></div></div></section>

  const renderProfile = () => {
    const isRecruiter = role === 'recruiter'
    return <section className="subpage profile-page"><div className="section-wrap"><button type="button" className="back-link" onClick={() => go(isRecruiter ? 'recruiter-dashboard' : 'applicant-dashboard')}><ChevronRight size={16} className="back-chevron" /> Back to dashboard</button><div className="section-heading"><p className="eyebrow">{isRecruiter ? 'RECRUITER ACCOUNT' : 'APPLICANT ACCOUNT'}</p><h1>{isRecruiter ? 'Build your recruiter profile.' : 'Make your profile stand out.'}</h1><p>{isRecruiter ? 'Tell candidates about you and your company.' : 'Help employers understand your background and skills.'}</p></div>{renderNotice()}<form className="profile-form" onSubmit={handleSaveProfile}><section className="profile-card"><h2>Personal information</h2><div className="profile-grid"><label>Full name<input name="full_name" defaultValue={profileData.full_name || ''} required minLength={2} /></label><label>Phone number<input name="phone" type="tel" defaultValue={profileData.phone || ''} placeholder="+880..." /></label><label>Location<input name="location" defaultValue={profileData.location || ''} placeholder="Dhaka, Bangladesh" /></label><label>Profile photo URL<input name="profile_photo_url" type="url" defaultValue={profileData.profile_photo_url || ''} placeholder="https://..." /></label></div></section>{isRecruiter ? <section className="profile-card"><h2>Company information</h2><div className="profile-grid"><label>Company name<input name="company_name" defaultValue={profileData.company_name || ''} required /></label><label>Your designation<input name="designation" defaultValue={profileData.designation || ''} placeholder="HR Manager, Recruiter..." /></label><label>Company location<input name="company_location" defaultValue={profileData.company_location || ''} /></label><label>Company website<input name="company_website" type="url" defaultValue={profileData.company_website || ''} placeholder="https://..." /></label><label>Company logo URL<input name="company_logo_url" type="url" defaultValue={profileData.company_logo_url || ''} placeholder="https://..." /></label><label className="profile-full">Company description<textarea name="company_description" rows={4} defaultValue={profileData.company_description || ''} /></label></div></section> : <section className="profile-card"><h2>Career information</h2><div className="profile-grid"><label className="profile-full">Professional headline<input name="headline" defaultValue={profileData.headline || ''} placeholder="e.g. Junior Frontend Developer" /></label><label>Education<textarea name="education" rows={3} defaultValue={profileData.education || ''} placeholder="Degree, institution, graduation year" /></label><label>Skills<textarea name="skills" rows={3} defaultValue={profileData.skills || ''} placeholder="React, communication, Excel..." /></label><label className="profile-full">Experience<textarea name="experience" rows={4} defaultValue={profileData.experience || ''} placeholder="Work history, internships, projects, achievements" /></label></div></section>}<div className="profile-actions"><button className="button button-dark" type="submit" disabled={loading}>{loading ? 'Saving...' : 'Save profile'}</button><button className="button button-outline" type="button" onClick={() => void signOut()}>Sign out</button></div></form></div></section>
  }

  const renderAdminDashboard = () => <section className="subpage"><div className="section-wrap"><div className="section-heading"><p className="eyebrow"><ShieldCheck size={15} /> ADMINISTRATION</p><h1>Admin dashboard</h1><p>Monitor the Job Hunt platform from one place.</p></div><div className="admin-dashboard-toolbar"><p className="muted-copy">Overview of records currently available in your Supabase database.</p><div className="admin-dashboard-actions"><button type="button" className="button button-outline" onClick={() => void loadAdminDashboard()} disabled={adminStatsLoading}>{adminStatsLoading ? 'Refreshing...' : 'Refresh totals'}</button><button type="button" className="button button-dark" onClick={() => void signOut()}>Sign out</button></div></div>{adminStatsError && <p className="inline-notice" role="status" data-type="error">{adminStatsError}</p>}<div className="admin-stats-grid">{[{ label: 'Total profiles', value: adminStats.users, icon: <Users size={22} />, detail: 'Records in profiles' }, { label: 'Applicants', value: adminStats.applicants, icon: <Users size={22} />, detail: 'Role employee' }, { label: 'Recruiters', value: adminStats.recruiters, icon: <Building2 size={22} />, detail: 'Role recruiter' }, { label: 'Job listings', value: adminStats.jobs, icon: <Briefcase size={22} />, detail: 'Records in jobs' }, { label: 'Applications', value: adminStats.applications, icon: <FileText size={22} />, detail: 'Records in applications' }, { label: 'Contact messages', value: adminStats.messages, icon: <MessageCircle size={22} />, detail: 'Records in contact_messages' }].map((item) => <article className="admin-stat-card" key={item.label}><span className="admin-stat-icon">{item.icon}</span><p>{item.label}</p><strong>{adminStatsLoading ? '…' : item.value}</strong><small>{item.detail}</small></article>)}</div><div className="admin-panel"><h2>Next management tools</h2><p className="muted-copy">User management, job moderation, application monitoring, and a contact inbox need their own secure actions and views.</p></div></div></section>



const renderApplicantDashboard = () => (
  <section className="subpage">
    <div className="section-wrap">
      <div className="section-heading">
        <p className="eyebrow">APPLICANT WORKSPACE</p>
        <h1>Welcome, {profileData.full_name || 'Job Seeker'}!</h1>
        <p>
          Explore opportunities, maintain your profile, and prepare for your next interview.
        </p>
      </div>

      {renderNotice()}

      {/* Dashboard statistics */}
      <div className="admin-stats-grid">
        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <Bookmark size={22} />
          </span>
          <p>Saved jobs</p>
          <strong>{savedJobs.length}</strong>
          <small>Saved to your account</small>
        </article>

        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <FileText size={22} />
          </span>
          <p>Applications</p>
          <strong>{applicationCount}</strong>
          <small>Jobs you have applied for</small>
        </article>

        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <CheckCircle2 size={22} />
          </span>
          <p>Profile</p>
          <strong>
            {profileData.full_name ? 'Started' : 'Incomplete'}
          </strong>
          <small>Keep your career information updated</small>
        </article>
      </div>

      {/* Resume management */}
      <div className="admin-panel">
        <h2><FileText size={20} /> My Resume</h2>
        <p className="muted-copy">Upload a PDF (maximum 10 MB). Your latest resume will be attached automatically to new job applications.</p>

        {applicantResumes.length > 0 && (
          <div className="resume-list">
            {applicantResumes.map((resume, index) => (
              <div className="applicant-card" key={resume.id}>
                <div className="applicant-card-header">
                  <div>
                    <h3>{resume.file_name}</h3>
                    <p className="muted-copy">Uploaded {new Date(resume.created_at).toLocaleDateString()}</p>
                    {index === 0 ? <span className="job-tag">Current resume</span> : <span className="job-tag">Previous resume · retained for application history</span>}
                  </div>
                  <span className="job-tag">PDF</span>
                </div>
                <div className="profile-actions">
                  <button type="button" className="button button-outline" disabled={resumeOpeningId === resume.id} onClick={() => void handleOpenResume(resume)}>
                    {resumeOpeningId === resume.id ? 'Opening...' : 'View resume'}
                  </button>
                  <button type="button" className="button button-outline" disabled={resumeDeleting} onClick={() => void handleDeleteResume(resume)}>
                    <Trash2 size={16} /> {resumeDeleting ? 'Deleting...' : 'Delete resume'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          className="button button-dark"
          aria-expanded={resumeUpdateOpen}
          onClick={() => {
            setResumeMode('keep')
            setResumeUpdateOpen((open) => !open)
          }}
          style={{ marginTop: 12 }}
        >
          {resumeUpdateOpen ? 'Cancel' : applicantResumes.length > 0 ? 'Update resume' : 'Upload resume'}
        </button>

        {resumeUpdateOpen && (
          <form className="contact-card" onSubmit={handleResumeUpload} style={{ marginTop: 16 }}>
            {applicantResumes.length > 0 && (
              <fieldset className="resume-choice-group" style={{ border: 0, padding: 0, margin: '0 0 18px' }}>
                <legend style={{ fontWeight: 700, marginBottom: 12 }}>What would you like to do?</legend>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
                  <input type="radio" name="resumeMode" value="keep" checked={resumeMode === 'keep'} onChange={() => setResumeMode('keep')} />
                  <span><strong>Keep the existing resume and add another</strong><br /><span className="muted-copy">Both resumes will be kept. The newly uploaded resume becomes the default for future applications.</span></span>
                </label>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <input type="radio" name="resumeMode" value="replace" checked={resumeMode === 'replace'} onChange={() => setResumeMode('replace')} />
                  <span><strong>Replace the existing resume</strong><br /><span className="muted-copy">The new resume becomes your current resume. Older resumes already attached to submitted applications are retained so recruiters can still access them.</span></span>
                </label>
              </fieldset>
            )}
            <label htmlFor="resume-file">Choose resume (PDF)</label>
            <input id="resume-file" name="resumeFile" type="file" accept="application/pdf,.pdf" required />
            <button type="submit" className="button button-dark" disabled={resumeUploading}>
              {resumeUploading ? 'Uploading...' : applicantResumes.length === 0 ? 'Upload resume' : resumeMode === 'keep' ? 'Upload and keep both' : 'Upload and replace'}
            </button>
          </form>
        )}
      </div>

      {/* My Applications */}
      <div className="admin-panel">
        <h2>My Applications</h2>
        <p className="muted-copy">
          Track the jobs you have applied for and check each application status.
        </p>

        {loadingApplicantData ? (
          <p>Loading your applications...</p>
        ) : applicationRecords.length === 0 ? (
          <p className="muted-copy">
            You have not applied for any jobs yet. Browse available jobs to get started.
          </p>
        ) : (
          <div className="job-grid">
            {applicationRecords.map((application) => {
              const job = Array.isArray(application.jobs)
                ? application.jobs[0]
                : application.jobs

              return (
                <article className="job-card" key={application.id}>
                  <div className="job-card-top">
                    <div className="company-symbol">
                      <Briefcase size={22} />
                    </div>
                    <span className="job-tag">
                      {application.status || 'submitted'}
                    </span>
                  </div>

                  <h3>{job?.title || 'Job listing unavailable'}</h3>
                  <p className="company-name">
                    {job?.company || 'Company unavailable'}
                  </p>

                  <div className="job-meta">
                    <span>
                      {job?.location || 'Location not specified'}
                    </span>
                  </div>

                  <p className="muted-copy">
                    Applied on:{' '}
                    {application.applied_at
                      ? new Date(application.applied_at).toLocaleDateString()
                      : 'Date unavailable'}
                  </p>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* Saved Jobs */}
      <div className="admin-panel">
        <h2>Saved Jobs</h2>
        <p className="muted-copy">
          Return to your bookmarked opportunities whenever you need them.
        </p>

        {loadingApplicantData ? (
          <p>Loading your saved jobs...</p>
        ) : savedJobRecords.length === 0 ? (
          <p className="muted-copy">
            You have not saved any jobs yet. Use the bookmark icon on a job to save it.
          </p>
        ) : (
          <div className="job-grid">
            {savedJobRecords.map((saved) => {
              const job = Array.isArray(saved.jobs)
                ? saved.jobs[0]
                : saved.jobs

              const liveJob = publicJobs.find(
                (item) => item.id === saved.job_id,
              )

              const alreadyApplied = appliedJobIds.includes(saved.job_id)

              return (
                <article className="job-card" key={saved.job_id}>
                  <div className="job-card-top">
                    <div className="company-symbol">
                      <Briefcase size={22} />
                    </div>

                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Remove saved job"
                      disabled={savingJobId === saved.job_id}
                      onClick={() => void toggleSavedJob(saved.job_id)}
                    >
                      <Bookmark size={19} fill="currentColor" />
                    </button>
                  </div>

                  <h3>{job?.title || 'Job listing unavailable'}</h3>
                  <p className="company-name">
                    {job?.company || 'Company unavailable'}
                  </p>

                  <div className="job-meta">
                    <span>
                      {job?.location || 'Location not specified'}
                    </span>
                  </div>

                  <p className="muted-copy">
                    Saved on:{' '}
                    {saved.created_at
                      ? new Date(saved.created_at).toLocaleDateString()
                      : 'Date unavailable'}
                  </p>

                  {liveJob && liveJob.status === 'active' && (
                    <button
                      type="button"
                      className="button button-dark"
                      disabled={alreadyApplied || applyingJobId === liveJob.id}
                      onClick={() => void handleApplyJob(liveJob)}
                    >
                      {applyingJobId === liveJob.id
                        ? 'Applying...'
                        : alreadyApplied
                          ? 'Already applied'
                          : 'Apply now'}
                      {!alreadyApplied && <ArrowRight size={17} />}
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="admin-panel">
        <h2>Quick actions</h2>
        <div className="profile-actions">
          <button
            type="button"
            className="button button-dark"
            onClick={() => go('home')}
          >
            Browse jobs <ArrowRight size={17} />
          </button>

          <button
            type="button"
            className="button button-outline"
            onClick={() => go('profile')}
          >
            Edit profile
          </button>

          <button
            type="button"
            className="button button-outline"
            onClick={() => go('practice')}
          >
            Interview practice
          </button>

          <button
            type="button"
            className="button button-outline"
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
      </div>

      {/* Recommended live jobs */}
      <div className="admin-panel">
        <h2>Recommended opportunities</h2>
        <p className="muted-copy">
          Browse live jobs published by recruiters.
        </p>

        <div className="job-grid">
          {publicJobs.length === 0 ? (
            <p className="muted-copy">
              No live jobs are available right now. Please check back later.
            </p>
          ) : (
            publicJobs.map((job) => {
              const alreadyApplied = appliedJobIds.includes(job.id)
              const alreadySaved = savedJobs.includes(job.id)

              return (
                <article className="job-card" key={job.id}>
                  <div className="job-card-top">
                    <div className="company-symbol">
                      <Briefcase size={22} />
                    </div>

                    <button
                      type="button"
                      className="icon-button"
                      aria-label={
                        alreadySaved ? 'Unsave job' : 'Save job'
                      }
                      disabled={savingJobId === job.id}
                      onClick={() => void toggleSavedJob(job.id)}
                    >
                      <Bookmark
                        size={19}
                        fill={alreadySaved ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>

                  <span className="job-tag">Live job</span>
                  <h3>{job.title}</h3>
                  <p className="company-name">{job.company}</p>

                  <div className="job-meta">
                    <span>
                      {job.location || 'Location not specified'}
                    </span>
                  </div>

                  <div className="job-card-bottom">
                    <span className="demo-label">Published job</span>

                    <button
                      type="button"
                      className="button button-dark button-small"
                      disabled={
                        alreadyApplied || applyingJobId === job.id
                      }
                      onClick={() => void handleApplyJob(job)}
                    >
                      {applyingJobId === job.id
                        ? 'Applying...'
                        : alreadyApplied
                          ? 'Applied'
                          : 'Apply now'}
                    </button>
                  </div>
                </article>
              )
            })
          )}
        </div>
      </div>
    </div>
  </section>
)


 
const renderRecruiterDashboard = () => (
  <section className="subpage">
    <div className="section-wrap">
      <div className="section-heading">
        <p className="eyebrow">
          <Building2 size={15} /> RECRUITER WORKSPACE
        </p>
        <h1>Welcome, {profileData.full_name || 'Recruiter'}!</h1>
        <p>Create, publish, and manage your job listings from one place.</p>
      </div>

      {renderNotice()}

      {/* Dashboard statistics */}
      <div className="admin-stats-grid">
        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <Building2 size={22} />
          </span>
          <p>Company profile</p>
          <strong>{profileData.company_name ? 'Added' : 'Incomplete'}</strong>
          <small>
            {profileData.company_name || 'Complete your company information'}
          </small>
        </article>

        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <Briefcase size={22} />
          </span>
          <p>Job postings</p>
          <strong>{recruiterJobs.length}</strong>
          <small>
            {recruiterJobs.filter((job) =>
              ['published', 'open', 'active'].includes(job.status),
            ).length} published or active
          </small>
        </article>

        <article className="admin-stat-card">
          <span className="admin-stat-icon">
            <FileText size={22} />
          </span>
          <p>Total applications</p>
          <strong>{recruiterApplications.length}</strong>
          <small>Applications to your job listings</small>
        </article>
      </div>

      {/* Job management */}
      <div className="admin-panel">
        <div className="admin-dashboard-toolbar">
          <div>
            <h2>My job listings</h2>
            <p className="muted-copy">
              Create a listing, save it as a draft, or publish it for applicants.
            </p>
          </div>

          <div className="admin-dashboard-actions">
            <button
              type="button"
              className="button button-outline"
              onClick={() => {
                void loadRecruiterJobs()
              }}
              disabled={jobsLoading}
            >
              {jobsLoading ? 'Refreshing...' : 'Refresh'}
            </button>

            <button
              type="button"
              className="button button-dark"
              onClick={openNewJobForm}
            >
              <Plus size={17} /> Post a job
            </button>
          </div>
        </div>

        {/* Create and edit job form */}
        {jobFormOpen && (
          <form className="contact-card" onSubmit={handleSaveJob}>
            <h2>{jobEditor ? 'Edit job listing' : 'Create a job listing'}</h2>

            <div className="profile-grid">
              <label>
                Job title *
                <input
                  name="title"
                  required
                  defaultValue={jobEditor?.title ?? ''}
                  placeholder="e.g. Frontend Developer"
                />
              </label>

              <label>
                Company *
                <input
                  name="company"
                  required
                  defaultValue={
                    jobEditor?.company ?? profileData.company_name ?? ''
                  }
                  placeholder="Company name"
                />
              </label>

              <label>
                Location
                <input
                  name="location"
                  defaultValue={
                    jobEditor?.location ?? profileData.company_location ?? ''
                  }
                  placeholder="Dhaka / Remote"
                />
              </label>

              <label>
                Application deadline
                <input
                  name="deadline"
                  type="date"
                  defaultValue={jobEditor?.deadline ?? ''}
                />
              </label>

              <label>
                Minimum salary
                <input
                  name="salary_min"
                  type="number"
                  min="0"
                  step="any"
                  defaultValue={jobEditor?.salary_min ?? ''}
                  placeholder="e.g. 30000"
                />
              </label>

              <label>
                Maximum salary
                <input
                  name="salary_max"
                  type="number"
                  min="0"
                  step="any"
                  defaultValue={jobEditor?.salary_max ?? ''}
                  placeholder="e.g. 60000"
                />
              </label>

              <label>
                Status
                <select
                  name="status"
                  defaultValue={
                    ['published', 'open', 'active'].includes(
                      jobEditor?.status ?? '',
                    )
                      ? 'published'
                      : 'draft'
                  }
                >
                  <option value="draft">Save as draft</option>
                  <option value="published">Publish job</option>
                </select>
              </label>

              <label className="profile-full">
                Job description *
                <textarea
                  name="description"
                  rows={7}
                  required
                  defaultValue={jobEditor?.description ?? ''}
                  placeholder="Describe the role, responsibilities, qualifications, and how to apply."
                />
              </label>
            </div>

            <div className="profile-actions">
              <button
                type="submit"
                className="button button-dark"
                disabled={jobSaving}
              >
                {jobSaving
                  ? 'Saving...'
                  : jobEditor
                    ? 'Save changes'
                    : 'Save job'}
              </button>

              <button
                type="button"
                className="button button-outline"
                onClick={() => {
                  setJobFormOpen(false)
                  setJobEditor(null)
                }}
              >
                Cancel
              </button>
            </div>

            <p className="muted-copy">
              Required fields are marked with *. Published jobs become visible
              to visitors when your Supabase policies permit public access.
            </p>
          </form>
        )}

        {jobsLoading && (
          <p className="muted-copy">Loading your job listings...</p>
        )}

        {!jobsLoading && recruiterJobs.length === 0 && (
          <div className="empty-state">
            <Briefcase size={28} />
            <h3>No job listings yet</h3>
            <p className="muted-copy">
              Create your first job listing to get started.
            </p>
            <button
              type="button"
              className="button button-dark"
              onClick={openNewJobForm}
            >
              <Plus size={17} /> Post your first job
            </button>
          </div>
        )}

        {/* Job cards and their applicants */}
        <div className="job-grid">
          {recruiterJobs.map((job) => {
            const jobApplications = recruiterApplications.filter(
              (application) => application.job_id === job.id,
            )

            return (
              <article className="job-card" key={job.id}>
                <div className="job-card-top">
                  <div className="company-symbol">
                    <Briefcase size={22} />
                  </div>
                  <span className="job-tag">{job.status}</span>
                </div>

                <h3>{job.title}</h3>
                <p className="company-name">{job.company}</p>

                <div className="job-meta">
                  <span>{job.location || 'Location not specified'}</span>
                </div>

                {(job.salary_min !== null || job.salary_max !== null) && (
                  <p className="muted-copy">
                    Salary: {job.salary_min ?? '—'} – {job.salary_max ?? '—'}
                  </p>
                )}

                {job.deadline && (
                  <p className="muted-copy">Deadline: {job.deadline}</p>
                )}

                <p>
                  {job.description.length > 160
                    ? `${job.description.slice(0, 160)}…`
                    : job.description}
                </p>

                {/* Applicant count and details */}
                <div className="applicants-section">
                  <h3>
                    <Users size={18} /> Applicants ({jobApplications.length})
                  </h3>

                  {recruiterApplicantsLoading ? (
                    <p className="muted-copy">Loading applicants...</p>
                  ) : jobApplications.length === 0 ? (
                    <p className="muted-copy">
                      No applications received for this job yet.
                    </p>
                  ) : (
                    <div className="applicant-list">
                      {jobApplications.map((application) => {
                        const applicant = application.applicant

                        return (
                          <div
                            className="applicant-card"
                            key={application.id}
                          >
                            <div className="applicant-card-header">
                              <div>
                                <h4>
                                  {applicant?.full_name || 'Applicant'}
                                </h4>
                                <p className="muted-copy">
                                  {applicant?.headline || 'Job applicant'}
                                </p>
                              </div>

                              <span className="job-tag">
                                {application.status || 'submitted'}
                              </span>
                            </div>

                            {applicant?.phone && (
                              <p>
                                <strong>Phone:</strong> {applicant.phone}
                              </p>
                            )}

                            {applicant?.location && (
                              <p>
                                <strong>Location:</strong> {applicant.location}
                              </p>
                            )}

                            {applicant?.skills && (
                              <p>
                                <strong>Skills:</strong>{' '}
                                {Array.isArray(applicant.skills)
                                  ? applicant.skills.join(', ')
                                  : applicant.skills}
                              </p>
                            )}

                            <p className="muted-copy">
                              Applied on:{' '}
                              {application.applied_at
                                ? new Date(
                                    application.applied_at,
                                  ).toLocaleDateString()
                                : 'Date unavailable'}
                            </p>

                            {application.resume ? (
                              <button
                                type="button"
                                className="button button-outline"
                                disabled={resumeOpeningId === application.resume.id}
                                onClick={() => void handleOpenResume(application.resume)}
                              >
                                <FileText size={16} /> {resumeOpeningId === application.resume.id ? 'Opening resume...' : `View resume: ${application.resume.file_name}`}
                              </button>
                            ) : (
                              <p className="muted-copy">No resume was attached to this application.</p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Existing job actions */}
                <div className="profile-actions">
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => {
                      setJobEditor(job)
                      setJobFormOpen(true)
                      clearNotice()
                    }}
                  >
                    <Pencil size={16} /> Edit
                  </button>

                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => void handleDeleteJob(job)}
                  >
                    <Trash2 size={16} /> Delete
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      </div>

      {/* Quick actions */}
      <div className="admin-panel">
        <h2>Quick actions</h2>
        <div className="profile-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={() => go('profile')}
          >
            Manage company profile
          </button>

          <button
            type="button"
            className="button button-outline"
            onClick={() => go('contact')}
          >
            Contact support
          </button>

          <button
            type="button"
            className="button button-outline"
            onClick={() => void signOut()}
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  </section>
)

  return <div className="app-shell">
    {!isSupabaseConfigured && <div className="setup-banner"><span className="setup-dot" /> Demo mode: Connect your Supabase settings to enable account features.</div>}
    <header className="site-header"><div className="header-inner"><button type="button" className="brand" onClick={() => go('home')} aria-label="Job Hunt home"><span className="brand-mark"><Briefcase size={22} /></span><span>Job<span className="brand-light">Hunt</span></span></button><button type="button" className="menu-toggle" onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileMenuOpen}>{mobileMenuOpen ? <X size={23} /> : <Menu size={23} />}</button><nav className={`main-nav${mobileMenuOpen ? ' nav-open' : ''}`} aria-label="Main navigation"><button type="button" className="nav-link" onClick={() => go('home')}>Home</button><button type="button" className="nav-link" onClick={() => go('practice')}>Interview Practice</button><button type="button" className="nav-link" onClick={() => go('contact')}>Contact Us</button><button type="button" className="button button-dark button-small" onClick={() => openLogin('applicant')}>Sign in <ArrowRight size={16} /></button></nav></div></header>
    <main>
      {page === 'home' && <>
        <section className="hero"><div className="section-wrap hero-inner"><div className="hero-copy"><p className="eyebrow"><Sparkles size={15} /> YOUR NEXT CHAPTER STARTS HERE</p><h1>Find a job that<br /><span className="hero-highlight">moves you forward.</span></h1><p className="hero-description">Discover opportunities, showcase your skills, and take the next step in your career with Job Hunt.</p><form className="job-search" onSubmit={(e) => { e.preventDefault(); const keyword = search.trim(); if (!keyword) { showNotice('Enter a job title or keyword to search.'); return }; const matches = sampleJobs.filter((job) => `${job.title} ${job.company} ${job.location} ${job.category}`.toLowerCase().includes(keyword.toLowerCase())); showNotice(matches.length ? `Found ${matches.length} matching sample ${matches.length === 1 ? 'role' : 'roles'} below. These are demonstration listings, not live database jobs.` : 'No matching sample jobs found. Live job search will be connected to your Supabase jobs table next.', 'info'); document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }) }}><Search size={20} /><input type="search" aria-label="Job title or keyword" placeholder="Job title, skill, or keyword" value={search} onChange={(e) => setSearch(e.target.value)} /><button type="submit" className="button button-dark">Find jobs <ArrowRight size={16} /></button></form>{renderNotice()}<div className="hero-proof"><span><CheckCircle2 size={16} /> Career opportunities</span><span><CheckCircle2 size={16} /> Interview preparation</span></div></div><div className="hero-art" aria-label="Career illustration"><div className="art-sun" /><div className="art-window"><div className="window-grid"><span /><span /><span /><span /></div></div><div className="art-plant"><span /><span /><span /><span /></div><div className="art-person"><div className="person-hair" /><div className="person-head" /><div className="person-neck" /><div className="person-body" /><div className="person-arm" /><div className="person-laptop"><Briefcase size={30} /></div></div><div className="floating-card card-match"><span className="match-icon"><CheckCircle2 size={19} /></span><span><strong>New possibilities</strong><small>Your next step starts here</small></span></div><div className="floating-card card-role"><span className="role-icon"><Briefcase size={18} /></span><span><strong>Career growth</strong><small>One step at a time</small></span></div></div></div></section>
        <section className="trust-strip"><div className="section-wrap trust-inner"><span>Built for your next career move</span><div className="trust-item"><Search size={18} /> Discover</div><div className="trust-item"><FileText size={18} /> Prepare</div><div className="trust-item"><GraduationCap size={18} /> Grow</div></div></section>

<section className="jobs-section" id="jobs">
  <div className="section-wrap">
    <div className="section-heading">
      <p className="eyebrow">YOUR CAREER STARTS HERE</p>
      <h2>Explore career possibilities</h2>
      <p>
        Discover opportunities and start planning your next move.
        Live listings come from our jobs database.
      </p>
    </div>

    <div className="job-grid">
      {(publicJobs.length
        ? publicJobs.map((job) => ({
            ...job,
            location: job.location || 'Location not specified',
            category: 'Live job',
            icon: 'job',
          }))
        : sampleJobs
      )
        .filter(
          (job) =>
            !search.trim() ||
            `${job.title} ${job.company} ${job.location} ${job.category}`
              .toLowerCase()
              .includes(search.trim().toLowerCase()),
        )
        .map((job) => {
          const liveJob = publicJobs.find(
            (item) => item.id === job.id,
          )
          const alreadyApplied = appliedJobIds.includes(job.id)

          return (
            <article className="job-card" key={job.id}>
              <div className="job-card-top">
                <div className="company-symbol">
                  {job.icon === 'code' ? (
                    <Briefcase size={22} />
                  ) : job.icon === 'marketing' ? (
                    <Sparkles size={22} />
                  ) : (
                    <Building2 size={22} />
                  )}
                </div>

                <button
                  type="button"
                  className="icon-button"
                  aria-label={
                    savedJobs.includes(job.id)
                      ? `Remove ${job.title} from saved jobs`
                      : `Save ${job.title}`
                  }
                  onClick={() => toggleSavedJob(job.id)}
                >
                  <Bookmark
                    size={19}
                    fill={
                      savedJobs.includes(job.id)
                        ? 'currentColor'
                        : 'none'
                    }
                  />
                </button>
              </div>

              <span className="job-tag">{job.category}</span>
              <h3>{job.title}</h3>
              <p className="company-name">{job.company}</p>

              <div className="job-meta">
                <span>{job.location}</span>
              </div>

              <div className="job-card-bottom">
                <span className="demo-label">
                  {liveJob ? 'Published job' : 'Sample listing'}
                </span>

                {liveJob && (
                  <button
                    type="button"
                    className="button button-dark button-small"
                    disabled={
                      alreadyApplied ||
                      applyingJobId === job.id
                    }
                    onClick={() => void handleApplyJob(liveJob)}
                  >
                    {applyingJobId === job.id
                      ? 'Applying...'
                      : alreadyApplied
                        ? 'Applied'
                        : 'Apply now'}
                  </button>
                )}

                <button
                  type="button"
                  className="round-arrow"
                  aria-label={`Learn about ${job.title}`}
                  onClick={() =>
                    showNotice(
                      liveJob
                        ? `Job: ${liveJob.title}. ${liveJob.description}`
                        : 'This is a sample listing. You can apply to live jobs published by recruiters.',
                    )
                  }
                >
                  <ArrowRight size={18} />
                </button>
              </div>
            </article>
          )
        })}
    </div>

    <div className="section-footer">
      <p>
        <Bookmark size={16} /> Saved in this session: {savedJobs.length}
      </p>

      <button
        type="button"
        className="button button-outline"
        onClick={() =>
          showNotice(
            publicJobs.length
              ? 'Browse the published job listings above and use Apply now to submit your application.'
              : 'There are no live jobs available yet. Please check back later.',
          )
        }
      >
        Explore all jobs <ArrowRight size={16} />
      </button>
    </div>

    {renderNotice()}
  </div>
</section>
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
