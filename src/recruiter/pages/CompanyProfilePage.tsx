import { useState, type FormEvent } from 'react'
import { ExternalLink, Save } from 'lucide-react'
import { db, errorMessage, safeUrl } from '../../dashboard/lib'
import { Avatar, PageHeader, Panel } from '../../dashboard/ui'
import { ProfilePicture } from '../../dashboard/ProfilePicture'
import { useRecruiter } from '../context'

type Fields = {
  full_name: string
  designation: string
  phone: string
  company_name: string
  company_location: string
  company_website: string
  company_logo_url: string
  company_description: string
}

const LIMITS: Record<keyof Fields, number> = {
  full_name: 100, designation: 100, phone: 30, company_name: 150, company_location: 150,
  company_website: 300, company_logo_url: 500, company_description: 3000,
}

export function CompanyProfilePage() {
  const r = useRecruiter()
  const me = r.me
  const [f, setF] = useState<Fields>({
    full_name: me.full_name ?? '', designation: me.designation ?? '', phone: me.phone ?? '',
    company_name: me.company_name ?? '', company_location: me.company_location ?? '',
    company_website: me.company_website ?? '', company_logo_url: me.company_logo_url ?? '',
    company_description: me.company_description ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({})
  const [saving, setSaving] = useState(false)

  const set = (k: keyof Fields, v: string) => { setF((s) => ({ ...s, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })) }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const errs: Partial<Record<keyof Fields, string>> = {}
    const t = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as Fields
    if (t.full_name.length < 2) errs.full_name = 'Enter your name.'
    if (t.company_name.length < 2) errs.company_name = 'Enter your company name.'
    for (const k of Object.keys(LIMITS) as (keyof Fields)[]) if (t[k].length > LIMITS[k]) errs[k] = `Keep this under ${LIMITS[k]} characters.`
    if (t.company_website && !safeUrl(t.company_website)) errs.company_website = 'Enter a full website address starting with https://'
    if (t.company_logo_url && !safeUrl(t.company_logo_url)) errs.company_logo_url = 'Enter a full image URL starting with https://'
    if (t.phone && !/^[+\d][\d\s()-]{5,}$/.test(t.phone)) errs.phone = 'Enter a valid phone number.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      // Only company/profile fields are sent — never `role`.
      const payload = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v || null]))
      const { data, error } = await db().from('profiles').update(payload).eq('id', me.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Your profile could not be updated.')
      await r.refreshMe()
      r.toast('Company profile saved.', 'success')
    } catch (err) {
      r.toast(`Could not save: ${errorMessage(err)}`, 'error')
    } finally { setSaving(false) }
  }

  const err = (k: keyof Fields) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null
  const website = safeUrl(f.company_website.trim())

  return (
    <>
      <PageHeader title="Company profile" description="Shown to candidates alongside your jobs. New jobs use your company name and location by default." />
      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Details">
          <h3 className="adm-h3 adm-mt0">Your profile picture</h3>
          <ProfilePicture userId={me.id} name={f.full_name || me.full_name} url={me.profile_photo_url} onChanged={r.refreshMe} toast={r.toast} confirm={r.confirm} />
          <h3 className="adm-h3">Company details</h3>
          <form className="adm-form" onSubmit={save} noValidate>
            <div className="adm-form-grid">
              <label className="adm-field"><span>Your name *</span><input value={f.full_name} onChange={(e) => set('full_name', e.target.value)} maxLength={LIMITS.full_name} aria-invalid={!!errors.full_name} />{err('full_name')}</label>
              <label className="adm-field"><span>Your designation</span><input value={f.designation} onChange={(e) => set('designation', e.target.value)} maxLength={LIMITS.designation} placeholder="HR Manager" />{err('designation')}</label>
              <label className="adm-field"><span>Contact phone</span><input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={LIMITS.phone} aria-invalid={!!errors.phone} />{err('phone')}</label>
              <label className="adm-field"><span>Company name *</span><input value={f.company_name} onChange={(e) => set('company_name', e.target.value)} maxLength={LIMITS.company_name} aria-invalid={!!errors.company_name} />{err('company_name')}</label>
              <label className="adm-field"><span>Company location</span><input value={f.company_location} onChange={(e) => set('company_location', e.target.value)} maxLength={LIMITS.company_location} placeholder="Dhaka, Bangladesh" />{err('company_location')}</label>
              <label className="adm-field"><span>Company website</span><input type="url" value={f.company_website} onChange={(e) => set('company_website', e.target.value)} maxLength={LIMITS.company_website} placeholder="https://example.com" aria-invalid={!!errors.company_website} />{err('company_website')}</label>
              <label className="adm-field adm-field-full"><span>Company logo URL</span><input type="url" value={f.company_logo_url} onChange={(e) => set('company_logo_url', e.target.value)} maxLength={LIMITS.company_logo_url} placeholder="https://…/logo.png" aria-invalid={!!errors.company_logo_url} />{err('company_logo_url')}
                <span className="adm-muted adm-small adm-field-help">Paste a link to an image that is already online. Logo file upload is not set up yet (it needs a public Storage bucket — see RECRUITER_SETUP.md).</span>
              </label>
              <label className="adm-field adm-field-full"><span>About the company</span><textarea rows={6} value={f.company_description} onChange={(e) => set('company_description', e.target.value)} maxLength={LIMITS.company_description} />{err('company_description')}</label>
            </div>
            <div className="adm-btn-row"><button type="submit" className="adm-btn adm-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save profile'}</button></div>
          </form>
        </Panel>
        <Panel title="How candidates see you">
          <div className="adm-profile-head">
            <Avatar name={f.company_name || f.full_name} url={f.company_logo_url} size={56} />
            <div><strong>{f.company_name || 'Company name'}</strong><span>{f.company_location || 'Location'}</span>{website && <a className="adm-link adm-small" href={website} target="_blank" rel="noopener noreferrer nofollow">{new URL(website).hostname} <ExternalLink size={11} /></a>}</div>
          </div>
          <p className="adm-longtext adm-mt">{f.company_description || 'Add a short description of your company.'}</p>
          <div className="adm-profile-head adm-mt">
            <Avatar name={f.full_name} url={me.profile_photo_url} size={36} />
            <div><span className="adm-small">Recruiter: {f.full_name || '—'}{f.designation ? `, ${f.designation}` : ''}</span></div>
          </div>
        </Panel>
      </div>
    </>
  )
}
