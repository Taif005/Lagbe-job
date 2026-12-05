import type { CountEmbed } from '../dashboard/lib'

export type RecruiterSection =
  | 'overview'
  | 'jobs'
  | 'post-job'
  | 'pipeline'
  | 'applicants'
  | 'shortlisted'
  | 'interviews'
  | 'notifications'
  | 'company'
  | 'settings'
  | 'support'

export type RecruiterParams = {
  jobId?: string
  jobLabel?: string
  /** Job to edit on the Post a Job page. */
  editJobId?: string
}

export type JobStatus = 'draft' | 'active' | 'closed'

export type RecruiterProfile = {
  id: string
  full_name: string | null
  role: string
  phone: string | null
  location: string | null
  created_at: string
  company_name: string | null
  designation: string | null
  company_location: string | null
  company_website: string | null
  company_description: string | null
  company_logo_url: string | null
  profile_photo_url: string | null
  is_suspended?: boolean | null
}

export type Job = {
  id: string
  recruiter_id: string
  title: string
  company: string
  description: string
  location: string | null
  salary_min: number | null
  salary_max: number | null
  deadline: string | null
  status: JobStatus | string
  created_at: string
  updated_at: string
}

export type JobWithCounts = Job & { applications: CountEmbed }

export type ApplicantProfile = {
  id: string
  full_name: string | null
  phone: string | null
  location: string | null
  headline: string | null
  skills: string | null
  experience: string | null
  education: string | null
  profile_photo_url: string | null
}

export type ResumeMeta = { id: string; file_name: string; created_at: string }

export type ApplicationRow = {
  id: string
  status: string
  applied_at: string
  resume_id: string | null
  job: { id: string; title: string; company: string } | null
  applicant: ApplicantProfile | null
  resume: ResumeMeta | null
}

export type Interview = {
  id: string
  application_id: string
  scheduled_at: string
  ends_at: string | null
  status: string
  interview_mode: 'online' | 'in_person' | null
  meeting_url: string | null
  location: string | null
  notes: string | null
  timezone: string | null
  cancel_reason: string | null
  created_at: string
}

export type InterviewRow = Interview & {
  application: { id: string; status: string; applicant: { id: string; full_name: string | null } | null; job: { id: string; title: string } | null } | null
}

export type ApplicationEvent = {
  id: number
  event_type: string
  from_status: string | null
  to_status: string | null
  interview_id: string | null
  note: string | null
  created_at: string
}

export type NotificationRow = {
  id: string
  user_id: string
  type: string | null
  message: string | null
  created_at: string
  read_at: string | null
}

export type RecruiterStats = {
  jobs: number
  jobs_active: number
  jobs_draft: number
  jobs_closed: number
  applications: number
  applications_7d: number
  submitted: number
  reviewed: number
  shortlisted: number
  interview: number
  hired: number
  rejected: number
  interviews_scheduled: number
  interviews_upcoming: number
  interviews_next_7d: number
}

/** What the interview form needs to know about the application. */
export type InterviewTarget = {
  applicationId: string
  applicantName: string
  jobTitle: string
  interview?: Interview
}
