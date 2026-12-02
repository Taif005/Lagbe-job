import { useState, type FormEvent } from 'react'
import { Save } from 'lucide-react'
import { db, errorMessage, safeUrl } from '../../dashboard/lib'
import { Avatar, PageHeader, Panel } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { profileChecklist } from '../api'

type Fields = { full_name: string; phone: string; location: string; headline: string; skills: string; education: string; experience: string; profile_photo_url: string }

const LIMITS: Record<keyof Fields, number> = { full_name: 100, phone: 30, location: 120, headline: 150, skills: 2000, education: 3000, experience: 5000, profile_photo_url: 500 }

export function ProfilePage() {
  const a = useApplicant()
  const me = a.me
  const [f, setF] = useState<Fields>({
    full_name: me.full_name ?? '', phone: me.phone ?? '', location: me.location ?? '', headline: me.headline ?? '',
    skills: me.skills ?? '', education: me.education ?? '', experience: me.experience ?? '', profile_photo_url: me.profile_photo_url ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({})
  const [saving, setSaving] = useState(false)
  const set = (k: keyof Fields, v: string) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })) }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const t = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as Fields
    const errs: Partial<Record<keyof Fields, string>> = {}
    if (t.full_name.length < 2) errs.full_name = 'Enter your full name.'
    if (t.phone && !/^[+\d][\d\s()-]{5,}$/.test(t.phone)) errs.phone = 'Enter a valid phone number, e.g. +8801XXXXXXXXX.'
    if (t.profile_photo_url && !safeUrl(t.profile_photo_url)) errs.profile_photo_url = 'Enter a full image link starting with https://'
    for (const k of Object.keys(LIMITS) as (keyof Fields)[]) if (t[k].length > LIMITS[k]) errs[k] = `Keep this under ${LIMITS[k]} characters.`
    setErrors(errs)
    if (Object.keys(errs).length) { a.toast('Please fix the highlighted fields.', 'error'); return }
    setSaving(true)
    try {
      // Only these profile fields are sent — never `role` — and only for your own row.
      const payload = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v || null]))
      const { data, error } = await db().from('profiles').update(payload).eq('id', me.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Your profile could not be updated.')
      await a.refreshMe()
      a.toast('Profile saved.', 'success')
    } catch (err) {
      a.toast(`Could not save your profile: ${errorMessage(err)}`, 'error')
    } finally { setSaving(false) }
  }

  const err = (k: keyof Fields) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null
  const checklist = profileChecklist({ ...me, ...f }, 1).filter((c) => c.key !== 'resume')
  const pct = Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100)

  return (
    <>
      <PageHeader title="My profile" description="Recruiters see this profile together with your application and resume." />
      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Profile details">
          <form className="adm-form" onSubmit={save} noValidate>
            <h3 className="adm-h3">Personal</h3>
            <div className="adm-form-grid">
              <label className="adm-field"><span>Full name *</span><input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} maxLength={LIMITS.full_name} autoComplete="name" aria-invalid={!!errors.full_name} />{err('full_name')}</label>
              <label className="adm-field"><span>Phone</span><input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={LIMITS.phone} autoComplete="tel" placeholder="+880…" aria-invalid={!!errors.phone} />{err('phone')}</label>
              <label className="adm-field"><span>Location</span><input value={f.location} onChange={(e) => set('location', e.target.value)} maxLength={LIMITS.location} placeholder="Dhaka, Bangladesh" />{err('location')}</label>
              <label className="adm-field"><span>Profile photo URL</span><input type="url" value={f.profile_photo_url} onChange={(e) => set('profile_photo_url', e.target.value)} maxLength={LIMITS.profile_photo_url} placeholder="https://…" aria-invalid={!!errors.profile_photo_url} />{err('profile_photo_url')}</label>
            </div>
            <h3 className="adm-h3">Career</h3>
            <div className="adm-form-grid">
              <label className="adm-field adm-field-full"><span>Professional headline</span><input value={f.headline} onChange={(e) => set('headline', e.target.value)} maxLength={LIMITS.headline} placeholder="e.g. Junior Frontend Developer" />{err('headline')}</label>
              <label className="adm-field adm-field-full"><span>Skills <span className="adm-muted">(separate with commas — used for job recommendations)</span></span><textarea rows={2} value={f.skills} onChange={(e) => set('skills', e.target.value)} maxLength={LIMITS.skills} placeholder="React, TypeScript, Communication, Excel" />{err('skills')}</label>
              <label className="adm-field adm-field-full"><span>Education</span><textarea rows={3} value={f.education} onChange={(e) => set('education', e.target.value)} maxLength={LIMITS.education} placeholder="Degree, institution, graduation year" />{err('education')}</label>
              <label className="adm-field adm-field-full"><span>Experience</span><textarea rows={5} value={f.experience} onChange={(e) => set('experience', e.target.value)} maxLength={LIMITS.experience} placeholder="Jobs, internships, projects, achievements" />{err('experience')}</label>
            </div>
            <div className="adm-btn-row"><button type="submit" className="adm-btn adm-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save profile'}</button></div>
          </form>
        </Panel>
        <Panel title={`Profile strength: ${pct}%`}>
          <div className="adm-profile-head">
            <Avatar name={f.full_name} url={f.profile_photo_url} size={56} />
            <div><strong>{f.full_name || 'Your name'}</strong><span>{f.headline || 'Add a headline'}</span><span className="adm-muted adm-small">{f.location}</span></div>
          </div>
          <div className="adm-progress adm-mt" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion"><span style={{ width: `${pct}%` }} /></div>
          <ul className="adm-checklist">
            {checklist.map((c) => <li key={c.key} className={c.done ? 'is-done' : ''}>{c.done ? '✓' : '○'} {c.label}</li>)}
          </ul>
          <p className="adm-muted adm-small">Photo upload isn't available yet — paste a link to an image that is already online. Your account type (applicant) can't be changed here.</p>
        </Panel>
      </div>
    </>
  )
}
