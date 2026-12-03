/** Display names for interview-question categories (keys stored in interview_questions.category). */
export const CATEGORY_LABEL: Record<string, string> = {
  hr_behavioral: 'HR & Behavioral',
  general: 'General interview',
  communication: 'Communication & Problem-solving',
  javascript: 'JavaScript & TypeScript',
  react: 'React & Frontend',
  backend: 'Backend & APIs',
  sql: 'SQL & Databases',
  python: 'Python & Data Analysis',
  marketing: 'Marketing, Sales & Customer Service',
  graduate: 'Fresh Graduate & Entry-level',
}
export const categoryLabel = (c: string | null | undefined) => (c ? CATEGORY_LABEL[c] ?? c.replace(/_/g, ' ') : 'All categories')

