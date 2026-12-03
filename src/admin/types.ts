export type DbRole = 'employee' | 'recruiter' | 'admin'
export type JobStatus = 'draft' | 'active' | 'closed'
export type MessageStatus = 'new' | 'in_progress' | 'replied' | 'resolved'

export type AdminSection =
  | 'overview'
  | 'users'
  | 'jobs'
  | 'recruiters'
  | 'applicants'
  | 'applications'
  | 'resumes'
  | 'interviews'
  | 'questions'
  | 'reports'
  | 'messages'
  | 'audit'
  | 'settings'
  | 'profile'

/** Optional filters passed when navigating between sections. */
export type SectionParams = {
  jobId?: string
  jobLabel?: string
  employeeId?: string
  employeeLabel?: string
  recruiterId?: string
  recruiterLabel?: string
  resumeId?: string
  resumeLabel?: string
  /** Pre-filter the audit log to one record. */
  auditTable?: string
  auditTargetId?: string
}

export type Profile = {
  id: string
  full_name: string | null
  role: DbRole | string
  phone: string | null
  location: string | null
  created_at: string
  headline: string | null
  education: string | null
  skills: string | null
  experience: string | null
  company_name: string | null
  designation: string | null
  company_location: string | null
  company_website: string | null
  company_description: string | null
  profile_photo_url: string | null
  company_logo_url: string | null
  is_suspended?: boolean | null
  suspended_at?: string | null
  suspended_reason?: string | null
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

export type Resume = {
  id: string
  employee_id: string
  file_name: string
  storage_path: string
  created_at: string
}

export type ContactMessage = {
  id: string
  name: string | null
  email: string | null
  subject: string | null
  message: string | null
  created_at: string
  status?: MessageStatus | null
  read_at?: string | null
  resolved_at?: string | null
}

export type AuthInfo = {
  id: string
  email: string | null
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  banned_until: string | null
}

export type DashboardStats = {
  users: number
  applicants: number
  recruiters: number
  admins: number
  suspended: number
  users_7d: number
  jobs: number
  jobs_active: number
  jobs_draft: number
  jobs_closed: number
  applications: number
  applications_7d: number
  resumes: number
  messages: number
  messages_new: number
  /** Added by migration 003 (absent before it is applied). */
  interviews_upcoming?: number
  interviews_next_7d?: number
  interviews_total?: number
}

export type SeriesPoint = { day: string; users: number; jobs: number; applications: number }

export type AuditEntry = {
  id: number
  admin_id: string | null
  action: string
  target_table: string
  target_id: string | null
  details: Record<string, unknown>
  created_at: string
}

export type { CountEmbed } from '../dashboard/lib'

export type PlatformSettings = {
  id: number
  support_email: string | null
  support_phone: string | null
  office_address: string | null
  announcement: string | null
  announcement_active: boolean
  updated_at: string
  /** Not readable from the app (column privileges); see the audit log for who changed settings. */
  updated_by?: string | null
}
