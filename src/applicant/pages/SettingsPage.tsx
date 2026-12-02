import { useState, type FormEvent } from 'react'
import { KeyRound, LogOut, ShieldCheck, SlidersHorizontal, Trash2, UserCircle } from 'lucide-react'
import { db, errorMessage, formatDate } from '../../dashboard/lib'
import { DetailGrid, FilterSelect, PageHeader, Panel } from '../../dashboard/ui'
import { useApplicant } from '../context'

export function SettingsPage({ onSignOut }: { onSignOut: () => void }) {
  const a = useApplicant()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [pwError, setPwError] = useState('')
  const [saving, setSaving] = useState(false)
  const [requesting, setRequesting] = useState(false)

  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (pw.length < 8) { setPwError('Use at least 8 characters.'); return }
    if (pw !== pw2) { setPwError('The passwords do not match.'); return }
    setPwError('')
    setSaving(true)
    try {
      const { error } = await db().auth.updateUser({ password: pw })
      if (error) throw error
      setPw(''); setPw2('')
      a.toast('Password changed. Use the new password next time you sign in.', 'success')
    } catch (err) {
      setPwError(errorMessage(err))
    } finally { setSaving(false) }
  }

  const requestDeletion = async () => {
    const { confirmed, input } = await a.confirm({
      title: 'Request account deletion',
      message: 'This sends a deletion request to the Job Lagbe team; your account is not deleted immediately. Accounts with applications are normally deactivated instead of erased, so recruiters keep an accurate record of what was submitted. Saved jobs and unused resumes can be removed. You will be contacted at your account email.',
      confirmLabel: 'Send request',
      danger: true,
      inputLabel: 'Reason (optional)',
    })
    if (!confirmed) return
    setRequesting(true)
    try {
      const { error } = await db().from('contact_messages').insert({
        name: a.me.full_name || 'Applicant',
        email: a.myEmail ?? '',
        subject: 'Account deletion request',
        message: `Applicant account deletion request.\nUser ID: ${a.me.id}\nReason: ${input || '(not given)'}`,
      })
      if (error) throw error
      a.toast('Your deletion request was sent to the Job Lagbe team.', 'success')
    } catch (err) {
      a.toast(`Could not send the request: ${errorMessage(err)}`, 'error')
    } finally { setRequesting(false) }
  }

  return (
    <>
      <PageHeader title="Account settings" description="Your sign-in details and privacy options." />
      <div className="adm-grid-2">
        <Panel title={<><UserCircle size={15} /> Account</>}>
          <DetailGrid items={[
            ['Email', a.myEmail],
            ['Account type', 'Applicant (job seeker)'],
            ['Member since', formatDate(a.me.created_at)],
          ]} />
          <div className="adm-btn-row">
            <button type="button" className="adm-btn" onClick={() => a.navigate('profile')}><UserCircle size={14} /> Edit profile</button>
            <button type="button" className="adm-btn" onClick={onSignOut}><LogOut size={14} /> Sign out</button>
          </div>
        </Panel>
        <Panel title={<><KeyRound size={15} /> Change password</>}>
          <form className="adm-form" onSubmit={changePassword} noValidate>
            <div className="adm-form-grid">
              <label className="adm-field"><span>New password</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={8} /></label>
              <label className="adm-field"><span>Confirm new password</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" minLength={8} /></label>
            </div>
            {pwError && <span className="adm-field-error" role="alert">{pwError}</span>}
            <div className="adm-btn-row"><button type="submit" className="adm-btn adm-btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Change password'}</button></div>
            <p className="adm-muted adm-small">Handled by Supabase Auth. If it asks you to sign in again first, sign out and back in, then retry.</p>
          </form>
        </Panel>
        <Panel title={<><SlidersHorizontal size={15} /> Preferences</>}>
          <p className="adm-muted adm-small">Saved in this browser.</p>
          <div className="adm-pref-row"><FilterSelect label="Items per page" value={String(a.prefs.pageSize)} onChange={(v) => a.setPrefs({ ...a.prefs, pageSize: Number(v) })} options={[{ value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }]} /></div>
          <label className="adm-check"><input type="checkbox" checked={a.prefs.sidebarCollapsed} onChange={(e) => a.setPrefs({ ...a.prefs, sidebarCollapsed: e.target.checked })} /> Collapse the sidebar on desktop</label>
        </Panel>
        <Panel title={<><ShieldCheck size={15} /> Privacy</>}>
          <ul className="adm-privacy-list">
            <li>Your profile and resume are shown only to recruiters of jobs you applied to, and to Job Lagbe administrators.</li>
            <li>Recruiters can open only the resume you attached to their job — not your other resumes.</li>
            <li>Resume links expire after 60 seconds and the files are stored privately.</li>
            <li>Notifications and interviews are visible only to you (and the recruiter involved).</li>
          </ul>
          <div className="adm-btn-row">
            <button type="button" className="adm-btn adm-btn-danger" disabled={requesting} onClick={() => void requestDeletion()}><Trash2 size={14} /> {requesting ? 'Sending…' : 'Request account deletion'}</button>
          </div>
        </Panel>
      </div>
    </>
  )
}
