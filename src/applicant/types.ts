export type ApplicantSection =
  | 'overview'
  | 'jobs'
  | 'applications'
  | 'saved'
  | 'resumes'
  | 'interviews'
  | 'practice'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'help'
  | 'messages'

export type ApplicantParams = { search?: string }

export type ApplicantProfile = {
  id: string
  full_name: string | null
  role: string
  phone: string | null
  location: string | null
  headline: string | null
  education: string | null
  skills: string | null
  experience: string | null
  profile_photo_url: string | null
  created_at: string
  is_suspended?: boolean | null
}

export type PublicJob = {
  id: string
  recruiter_id: string
  title: string
  company: string
  description: string
  location: string | null
  salary_min: number | null
  salary_max: number | null
  deadline: string | null
  status: string
  created_at: string
}

export type Company = {
  id: string
  company_name: string | null
  company_logo_url: string | null
  company_website: string | null
  company_description: string | null
  company_location: string | null
}

export type ResumeRow = {
  id: string
  employee_id: string
  file_name: string
  display_name?: string | null
  storage_path: string
  created_at: string
}

export type MyApplication = { id: string; status: string; applied_at: string }

export type ApplicantStats = {
  applications: number
  submitted: number
  reviewed: number
  shortlisted: number
  interview: number
  hired: number
  rejected: number
  saved: number
  resumes: number
  interviews_upcoming: number
  unread_notifications: number
}

export type MyInterview = {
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
  job: { id: string; title: string; company: string } | null
}
