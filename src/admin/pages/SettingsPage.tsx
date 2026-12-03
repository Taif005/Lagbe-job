import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, CircleAlert, CircleHelp, Globe, History, Loader2, Save, SlidersHorizontal, Stethoscope } from 'lucide-react'
import { useAdmin, useAsync } from '../hooks'
import { db, errorMessage, formatDateTime, invokeAdminUsers, isMissingMigration } from '../lib'
import type { PlatformSettings } from '../types'
import { ErrorBox, FilterSelect, PageHeader, Panel } from '../../dashboard/ui'

type Check = { label: string; state: 'ok' | 'fail' | 'warn'; detail: string }

async function runChecks(): Promise<Check[]> {
  const client = db()
  const [m1, m2, m3, edge] = await Promise.all([
    client.from('admin_audit_log').select('id').limit(1),
    client.from('application_events').select('id').limit(1),
    client.from('platform_settings').select('id').limit(1),
    invokeAdminUsers({ action: 'ping' }),
  ])
  return [
    { label: 'Migration 001 — admin dashboard', state: m1.error ? 'fail' : 'ok', detail: m1.error ? errorMessage(m1.error) : 'Admin policies, suspension and audit log are installed.' },
    { label: 'Migration 002 — recruiter workflow', state: m2.error ? 'fail' : 'ok', detail: m2.error ? errorMessage(m2.error) : 'Application statuses, interviews and history are installed.' },
    { label: 'Migration 003 — admin operations', state: m3.error ? 'fail' : 'ok', detail: m3.error ? errorMessage(m3.error) : 'Admin status overrides, interview management, reports and platform settings are installed.' },
    {
      label: 'admin-users Edge Function', state: edge.ok ? 'ok' : 'warn',
      detail: edge.ok ? 'Deployed. Suspension blocks Supabase Auth sign-in and account deletion is available.' : `Not available (${edge.message}). Suspension only sets the profile flag; account deletion is disabled.`,
    },
  ]
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function SettingsPage() {
  const admin = useAdmin()
  const checks = useAsync(runChecks, [])
  const settings = useAsync(async () => {
    const { data, error } = await db().from('platform_settings').select('id, support_email, support_phone, office_address, announcement, announcement_active, updated_at').eq('id', 1).maybeSingle()
    if (error) throw error
    return data as PlatformSettings | null
  }, [admin.refreshKey])

  const [form, setForm] = useState({ support_email: '', support_phone: '', office_address: '', announcement: '', announcement_active: false })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const s = settings.data
    if (s) setForm({ support_email: s.support_email ?? '', support_phone: s.support_phone ?? '', office_address: s.office_address ?? '', announcement: s.announcement ?? '', announcement_active: s.announcement_active })
  }, [settings.data])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    const t = { ...form, support_email: form.support_email.trim(), support_phone: form.support_phone.trim(), office_address: form.office_address.trim(), announcement: form.announcement.trim() }
    const errs: Record<string, string> = {}
    if (t.support_email && (!EMAIL_RE.test(t.support_email) || t.support_email.length > 200)) errs.support_email = 'Enter a valid email address.'
    if (t.support_phone && !/^[+\d][\d\s()-]{5,39}$/.test(t.support_phone)) errs.support_phone = 'Enter a valid phone number.'
    if (t.office_address.length > 300) errs.office_address = 'Keep the address under 300 characters.'
    if (t.announcement.length > 300) errs.announcement = 'Keep the announcement under 300 characters.'
    if (t.announcement_active && !t.announcement) errs.announcement = 'Write the announcement before turning it on.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await admin.ensureAdmin()
      const { data, error } = await db().from('platform_settings').update({
        support_email: t.support_email || null, support_phone: t.support_phone || null, office_address: t.office_address || null,
        announcement: t.announcement || null, announcement_active: t.announcement_active,
      }).eq('id', 1).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('The update was not permitted.')
      admin.toast('Platform settings saved. Visitors see the change on their next page load.', 'success')
      admin.notifyChanged()
    } catch (err) {
      admin.toast(`Could not save settings: ${errorMessage(err)}`, 'error')
    } finally { setSaving(false) }
  }

  const err = (k: string) => errors[k] ? <span className="adm-field-error" role="alert">{errors[k]}</span> : null

  return (
    <>
      <PageHeader title="Platform settings" description="Every setting here changes the live site. Supabase keys, Auth settings and other secrets are managed in the Supabase dashboard, never from this page." />

      <Panel title={<><Globe size={15} /> Public site information</>} actions={settings.data && <span className="adm-muted adm-small">Last changed {formatDateTime(settings.data.updated_at)}</span>}>
        {settings.error ? (
          <><ErrorBox error={settings.error} onRetry={settings.reload} />{isMissingMigration(settings.error) && <p className="adm-muted adm-small">Run migration 003 to enable platform settings.</p>}</>
        ) : settings.loading && !settings.data ? <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div> : (
          <form className="adm-form" onSubmit={save} noValidate>
            <p className="adm-muted adm-small">Support details appear on the Contact Us page. The announcement appears as a banner at the top of the public site while it is switched on.</p>
            <div className="adm-form-grid">
              <label className="adm-field"><span>Support email</span><input type="email" value={form.support_email} onChange={(e) => setForm({ ...form, support_email: e.target.value })} maxLength={200} placeholder="support@example.com" aria-invalid={!!errors.support_email} />{err('support_email')}</label>
              <label className="adm-field"><span>Support phone</span><input type="tel" value={form.support_phone} onChange={(e) => setForm({ ...form, support_phone: e.target.value })} maxLength={40} aria-invalid={!!errors.support_phone} />{err('support_phone')}</label>
              <label className="adm-field adm-field-full"><span>Office address</span><input value={form.office_address} onChange={(e) => setForm({ ...form, office_address: e.target.value })} maxLength={300} aria-invalid={!!errors.office_address} />{err('office_address')}</label>
              <label className="adm-field adm-field-full"><span>Announcement banner text <span className="adm-muted">({form.announcement.trim().length}/300)</span></span><input value={form.announcement} onChange={(e) => setForm({ ...form, announcement: e.target.value })} maxLength={300} placeholder="e.g. Scheduled maintenance on Friday 10 PM–11 PM." aria-invalid={!!errors.announcement} />{err('announcement')}</label>
            </div>
            <label className="adm-check"><input type="checkbox" checked={form.announcement_active} onChange={(e) => setForm({ ...form, announcement_active: e.target.checked })} /> Show the announcement banner on the public site</label>
            <div className="adm-btn-row">
              <button type="submit" className="adm-btn adm-btn-primary" disabled={saving}><Save size={14} /> {saving ? 'Saving…' : 'Save settings'}</button>
              <button type="button" className="adm-btn adm-btn-ghost" onClick={() => admin.navigate('audit', { auditTable: 'platform_settings' })}><History size={14} /> Change history</button>
            </div>
          </form>
        )}
      </Panel>

      <div className="adm-grid-2">
        <Panel title={<><SlidersHorizontal size={15} /> Dashboard preferences</>}>
          <p className="adm-muted adm-small">Saved in this browser only.</p>
          <div className="adm-pref-row">
            <FilterSelect label="Rows per page" value={String(admin.prefs.pageSize)} onChange={(v) => admin.setPrefs({ ...admin.prefs, pageSize: Number(v) })} options={[{ value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }]} />
          </div>
          <label className="adm-check">
            <input type="checkbox" checked={admin.prefs.sidebarCollapsed} onChange={(e) => admin.setPrefs({ ...admin.prefs, sidebarCollapsed: e.target.checked })} />
            Collapse the sidebar on desktop
          </label>
        </Panel>

        <Panel title={<><Stethoscope size={15} /> System checks</>} actions={<button type="button" className="adm-btn adm-btn-sm" onClick={checks.reload} disabled={checks.loading}>Re-run</button>}>
          {checks.loading ? <p className="adm-muted"><Loader2 size={14} className="adm-spin adm-inline-icon" /> Running checks…</p>
            : checks.error ? <ErrorBox error={checks.error} />
            : (
              <ul className="adm-checks">
                {(checks.data ?? []).map((c) => (
                  <li key={c.label}>
                    {c.state === 'ok' ? <CheckCircle2 size={16} className="adm-ok" /> : c.state === 'warn' ? <CircleHelp size={16} className="adm-warn" /> : <CircleAlert size={16} className="adm-fail" />}
                    <div><strong>{c.label}</strong><span>{c.detail}</span></div>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
      </div>
    </>
  )
}
