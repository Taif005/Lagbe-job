import { useState } from 'react'
import { CheckCircle2, CircleAlert, KeyRound, Loader2, SlidersHorizontal, Stethoscope, UserCircle } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, errorMessage, formatDate } from '../../dashboard/lib'
import { DetailGrid, FilterSelect, PageHeader, Panel } from '../../dashboard/ui'
import { useRecruiter } from '../context'
import { LOCAL_TZ } from '../workflow'

async function runChecks() {
  const client = db()
  const [stats, events, ivCols] = await Promise.all([
    client.rpc('recruiter_dashboard_stats'),
    client.from('application_events').select('id').limit(1),
    client.from('interviews').select('interview_mode').limit(1),
  ])
  return [
    { label: 'Recruiter database update', ok: !stats.error, detail: stats.error ? errorMessage(stats.error) : 'Statistics, shortlisting and status changes are available.' },
    { label: 'Interview scheduling fields', ok: !ivCols.error, detail: ivCols.error ? errorMessage(ivCols.error) : 'End time, online/in-person, link and location are available.' },
    { label: 'Application history', ok: !events.error, detail: events.error ? errorMessage(events.error) : 'Status changes and interviews are recorded.' },
  ]
}

export function SettingsPage() {
  const r = useRecruiter()
  const checks = useAsync(runChecks, [])
  const [sending, setSending] = useState(false)

  const sendReset = async () => {
    if (!r.myEmail) return
    setSending(true)
    try {
      const { error } = await db().auth.resetPasswordForEmail(r.myEmail, { redirectTo: `${window.location.origin}/` })
      if (error) throw error
      r.toast('Password reset email sent. Check your inbox.', 'success')
    } catch (e) {
      r.toast(`Could not send the email: ${errorMessage(e)}`, 'error')
    } finally { setSending(false) }
  }

  return (
    <>
      <PageHeader title="Settings" description="Preferences are saved in this browser. Your role and permissions are managed by Job Lagbe administrators." />
      <div className="adm-grid-2">
        <Panel title={<><UserCircle size={15} /> Account</>}>
          <DetailGrid items={[
            ['Email', r.myEmail],
            ['Account type', 'Recruiter'],
            ['Member since', formatDate(r.me.created_at)],
            ['Your timezone', LOCAL_TZ],
          ]} />
          <div className="adm-btn-row">
            <button type="button" className="adm-btn" disabled={sending || !r.myEmail} onClick={() => void sendReset()}><KeyRound size={14} /> {sending ? 'Sending…' : 'Send password reset email'}</button>
          </div>
        </Panel>
        <Panel title={<><SlidersHorizontal size={15} /> Preferences</>}>
          <div className="adm-pref-row">
            <FilterSelect label="Rows per page" value={String(r.prefs.pageSize)} onChange={(v) => r.setPrefs({ ...r.prefs, pageSize: Number(v) })} options={[{ value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }]} />
          </div>
          <label className="adm-check">
            <input type="checkbox" checked={r.prefs.sidebarCollapsed} onChange={(e) => r.setPrefs({ ...r.prefs, sidebarCollapsed: e.target.checked })} />
            Collapse the sidebar on desktop
          </label>
        </Panel>
      </div>
      <Panel title={<><Stethoscope size={15} /> System checks</>} actions={<button type="button" className="adm-btn adm-btn-sm" onClick={checks.reload} disabled={checks.loading}>Re-run</button>}>
        {checks.loading ? <p className="adm-muted"><Loader2 size={14} className="adm-spin adm-inline-icon" /> Checking…</p> : (
          <ul className="adm-checks">
            {(checks.data ?? []).map((c) => (
              <li key={c.label}>
                {c.ok ? <CheckCircle2 size={16} className="adm-ok" /> : <CircleAlert size={16} className="adm-fail" />}
                <div><strong>{c.label}</strong><span>{c.detail}</span></div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
