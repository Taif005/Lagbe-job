import { useState, type FormEvent } from 'react'
import { KeyRound, Save } from 'lucide-react'
import { useAdmin } from '../hooks'
import { db, errorMessage, formatDate, safeUrl } from '../lib'
import { Avatar, DetailGrid, PageHeader, Panel, RoleBadge } from '../../dashboard/ui'

export function ProfilePage() {
  const admin = useAdmin()
  const me = admin.me
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)
  const [photo, setPhoto] = useState(me.profile_photo_url ?? '')

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const full_name = String(f.get('full_name') ?? '').trim()
    const phone = String(f.get('phone') ?? '').trim()
    const location = String(f.get('location') ?? '').trim()
    const profile_photo_url = String(f.get('profile_photo_url') ?? '').trim()
    if (full_name.length < 2 || full_name.length > 100) { admin.toast('Display name must be 2–100 characters.', 'error'); return }
    if (profile_photo_url && !safeUrl(profile_photo_url)) { admin.toast('Profile photo must be a valid http(s) URL.', 'error'); return }
    setSaving(true)
    try {
      // Role is intentionally not part of this update.
      const { data, error } = await db().from('profiles')
        .update({ full_name, phone: phone || null, location: location || null, profile_photo_url: profile_photo_url || null })
        .eq('id', me.id).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('The update was not permitted.')
      await admin.refreshMe()
      admin.toast('Your profile was updated.', 'success')
    } catch (err) {
      admin.toast(`Could not save profile: ${errorMessage(err)}`, 'error')
    } finally { setSaving(false) }
  }

  const sendReset = async () => {
    if (!admin.myEmail) return
    setSending(true)
    try {
      const { error } = await db().auth.resetPasswordForEmail(admin.myEmail, { redirectTo: `${window.location.origin}/` })
      if (error) throw error
      admin.toast('Password reset email sent. Check your inbox.', 'success')
    } catch (err) {
      admin.toast(`Could not send reset email: ${errorMessage(err)}`, 'error')
    } finally { setSending(false) }
  }

  return (
    <>
      <PageHeader title="My admin profile" description="Your display name and photo appear in the admin header." />
      <div className="adm-grid-2 adm-grid-2-wide">
        <Panel title="Profile details">
          <form className="adm-form" onSubmit={save}>
            <div className="adm-profile-head">
              <Avatar name={me.full_name} url={photo} size={56} />
              <div><strong>{me.full_name || 'Administrator'}</strong><span>{admin.myEmail}</span></div>
            </div>
            <div className="adm-form-grid">
              <label className="adm-field"><span>Display name *</span><input name="full_name" defaultValue={me.full_name ?? ''} required minLength={2} maxLength={100} /></label>
              <label className="adm-field"><span>Phone</span><input name="phone" type="tel" defaultValue={me.phone ?? ''} maxLength={40} /></label>
              <label className="adm-field"><span>Location</span><input name="location" defaultValue={me.location ?? ''} maxLength={120} /></label>
              <label className="adm-field"><span>Profile photo URL</span><input name="profile_photo_url" type="url" value={photo} onChange={(e) => setPhoto(e.target.value)} placeholder="https://…" maxLength={500} /></label>
            </div>
            <div className="adm-btn-row">
              <button type="submit" className="adm-btn adm-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save profile'}</button>
            </div>
          </form>
        </Panel>
        <Panel title="Account">
          <DetailGrid items={[
            ['Email', admin.myEmail],
            ['Role', <RoleBadge role={me.role} />],
            ['Member since', formatDate(me.created_at)],
          ]} />
          <p className="adm-muted adm-small">Your role can only be changed by another administrator or from the Supabase SQL Editor.</p>
          <div className="adm-btn-row">
            <button type="button" className="adm-btn" onClick={() => void sendReset()} disabled={sending || !admin.myEmail}><KeyRound size={14} /> {sending ? 'Sending…' : 'Send password reset email'}</button>
          </div>
        </Panel>
      </div>
    </>
  )
}
