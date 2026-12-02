import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { useAsync } from '../../dashboard/hooks'
import { db, one } from '../../dashboard/lib'
import { EmptyState, ErrorBox, PageHeader, Panel } from '../../dashboard/ui'
import { useApplicant } from '../context'
import { InterviewCard } from '../InterviewCard'
import type { MyInterview } from '../types'

type Tab = 'upcoming' | 'past' | 'cancelled'

export function InterviewsPage() {
  const a = useApplicant()
  const [tab, setTab] = useState<Tab>('upcoming')

  const { data, loading, error, reload } = useAsync(async () => {
    const { data: rows, error: e } = await db().from('interviews')
      .select('id, application_id, scheduled_at, ends_at, status, interview_mode, meeting_url, location, notes, timezone, cancel_reason, application:applications!inner(employee_id, job:jobs(id, title, company))')
      .eq('application.employee_id', a.me.id)
      .order('scheduled_at', { ascending: false })
      .limit(200)
    if (e) throw e
    return (rows ?? []).map((i) => {
      const app = one(i.application as unknown as { job: unknown } | null)
      return { ...i, job: one(app?.job as MyInterview['job'] | null) }
    }) as MyInterview[]
  }, [a.refreshKey])

  const now = Date.now()
  const all = data ?? []
  const groups: Record<Tab, MyInterview[]> = {
    upcoming: all.filter((i) => i.status === 'scheduled' && new Date(i.scheduled_at).getTime() > now).reverse(),
    past: all.filter((i) => i.status === 'completed' || i.status === 'no_show' || (i.status === 'scheduled' && new Date(i.scheduled_at).getTime() <= now)),
    cancelled: all.filter((i) => i.status === 'cancelled'),
  }
  const shown = groups[tab]

  return (
    <>
      <PageHeader title="Interviews" description="Interview invitations from recruiters, shown in your own timezone. Details are set by the recruiter — if something changes, you'll see it here and get a notification." />
      <div className="adm-tabs adm-tabs-page" role="tablist">
        {(['upcoming', 'past', 'cancelled'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
            {t === 'upcoming' ? 'Upcoming' : t === 'past' ? 'Past' : 'Cancelled'} {data && <span className="adm-muted">({groups[t].length})</span>}
          </button>
        ))}
      </div>
      <Panel>
        {error ? <ErrorBox error={error} onRetry={reload} />
          : loading && !data ? <div className="adm-drawer-loading"><span className="adm-skel" /><span className="adm-skel" /></div>
          : shown.length === 0 ? <EmptyState icon={<CalendarClock size={20} />} title={tab === 'upcoming' ? 'No upcoming interviews' : tab === 'past' ? 'No past interviews' : 'No cancelled interviews'} message={tab === 'upcoming' ? 'When a recruiter schedules an interview with you, it will appear here.' : undefined} />
          : <div className="adm-iv-cards">{shown.map((iv) => <InterviewCard key={iv.id} iv={iv} showJob />)}</div>}
      </Panel>
      <p className="adm-muted adm-small adm-footnote">Job Lagbe does not send email or SMS invitations — check this page and your notifications. Use the calendar buttons to add an interview to your own calendar.</p>
    </>
  )
}
