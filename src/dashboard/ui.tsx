import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, RefreshCw, Search, X } from 'lucide-react'
import { errorMessage, initials, isMissingMigration, roleLabel, safeUrl } from './lib'

/* ----------------------------------------------------------------- layout */

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="adm-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="adm-page-actions">{actions}</div>}
    </div>
  )
}

export function Panel({ title, actions, children, className = '', flush = false }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={`adm-panel ${flush ? 'adm-panel-flush' : ''} ${className}`}>
      {(title || actions) && (
        <header className="adm-panel-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="adm-panel-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function StatCard({ label, value, icon, hint, onClick, loading }: { label: string; value: number | string | null | undefined; icon: ReactNode; hint?: string; onClick?: () => void; loading?: boolean }) {
  const content = (
    <>
      <span className="adm-stat-icon" aria-hidden="true">{icon}</span>
      <span className="adm-stat-body">
        <span className="adm-stat-label">{label}</span>
        <strong className="adm-stat-value">{loading ? <span className="adm-skel adm-skel-num" /> : (typeof value === 'number' ? value.toLocaleString() : value ?? '—')}</strong>
        {hint && <span className="adm-stat-hint">{hint}</span>}
      </span>
    </>
  )
  return onClick
    ? <button type="button" className="adm-stat adm-stat-link" onClick={onClick}>{content}</button>
    : <div className="adm-stat">{content}</div>
}

/* ----------------------------------------------------------------- inputs */

export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  const id = useId()
  return (
    <div className="adm-search">
      <label htmlFor={id} className="adm-sr-only">{label}</label>
      <Search size={15} aria-hidden="true" />
      <input id={id} type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} maxLength={80} />
      {value && <button type="button" className="adm-search-clear" aria-label="Clear search" onClick={() => onChange('')}><X size={14} /></button>}
    </div>
  )
}

export function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const id = useId()
  return (
    <div className="adm-field-inline">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

export function DateInput({ label, value, onChange, min, max }: { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const id = useId()
  return (
    <div className="adm-field-inline">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="date" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="adm-toolbar" role="search">{children}</div>
}

export function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="adm-chip">
      {label}
      <button type="button" aria-label={`Remove filter ${label}`} onClick={onClear}><X size={12} /></button>
    </span>
  )
}

/* ------------------------------------------------------------- pagination */

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : page * pageSize + 1
  const to = Math.min(total, (page + 1) * pageSize)
  return (
    <nav className="adm-pagination" aria-label="Pagination">
      <span>{from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}</span>
      <div>
        <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" onClick={() => onPage(page - 1)} disabled={page <= 0} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span className="adm-page-num">Page {page + 1} / {pages}</span>
        <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" onClick={() => onPage(page + 1)} disabled={page + 1 >= pages} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </nav>
  )
}

/* ----------------------------------------------------------------- badges */

export type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'olive'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`adm-badge adm-badge-${tone}`}>{children}</span>
}

export function RoleBadge({ role }: { role: string | null | undefined }) {
  const tone: Tone = role === 'admin' ? 'red' : role === 'recruiter' ? 'blue' : 'olive'
  return <Badge tone={tone}>{roleLabel(role)}</Badge>
}

export function JobStatusBadge({ status }: { status: string | null | undefined }) {
  const tone: Tone = status === 'active' ? 'green' : status === 'draft' ? 'amber' : status === 'closed' ? 'neutral' : 'neutral'
  const label = status === 'active' ? 'Active' : status === 'draft' ? 'Draft' : status === 'closed' ? 'Closed' : status || 'Unknown'
  return <Badge tone={tone}>{label}</Badge>
}

export function MessageStatusBadge({ status }: { status: string | null | undefined }) {
  if (status === 'resolved') return <Badge tone="green">Resolved</Badge>
  if (status === 'replied') return <Badge tone="olive">Replied</Badge>
  if (status === 'in_progress' || status === 'read') return <Badge tone="blue">In progress</Badge>
  if (status === 'new') return <Badge tone="amber">New</Badge>
  return <Badge>—</Badge>
}
export function Avatar({ name, url, size = 32 }: { name: string | null | undefined; url?: string | null; size?: number }) {
  // Remember which link failed, so a new picture is shown again after a broken one.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const src = safeUrl(url)
  return (
    <span className="adm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {src && src !== failedSrc ? <img src={src} alt="" onError={() => setFailedSrc(src)} referrerPolicy="no-referrer" /> : initials(name)}
    </span>
  )
}

/* --------------------------------------------------------- states/feedback */

export function EmptyState({ icon, title, message, action }: { icon?: ReactNode; title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="adm-empty">
      <span className="adm-empty-icon" aria-hidden="true">{icon ?? <Inbox size={22} />}</span>
      <strong>{title}</strong>
      {message && <p>{message}</p>}
      {action}
    </div>
  )
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const missing = isMissingMigration(error)
  return (
    <div className="adm-error" role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <div>
        <strong>{missing ? 'Database setup required' : 'Could not load data'}</strong>
        <p>{errorMessage(error)}</p>
      </div>
      {onRetry && <button type="button" className="adm-btn adm-btn-ghost" onClick={onRetry}><RefreshCw size={14} /> Retry</button>}
    </div>
  )
}

export function SkeletonRows({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <tbody aria-busy="true">
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} className="adm-skel-row">
          {Array.from({ length: cols }).map((__, c) => <td key={c}><span className="adm-skel" /></td>)}
        </tr>
      ))}
    </tbody>
  )
}

export function DetailGrid({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="adm-detail-grid">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value === null || value === undefined || value === '' ? <span className="adm-muted">—</span> : value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function LongText({ value }: { value: string | null | undefined }) {
  if (!value) return <p className="adm-muted">Not provided.</p>
  return <p className="adm-longtext">{value}</p>
}

/* ----------------------------------------------------------- drawer/modal */

function useEscape(active: boolean, onClose: () => void, yieldToModal = false) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    if (!active) return
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A dialog opened on top of a drawer closes first.
      if (yieldToModal && document.querySelector('.adm-overlay-center')) return
      ref.current()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [active, yieldToModal])
}

export function Drawer({ open, title, subtitle, onClose, children, footer }: { open: boolean; title: ReactNode; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  useEscape(open, onClose, true)
  useEffect(() => { if (open) closeRef.current?.focus() }, [open])
  if (!open) return null
  return (
    <div className="adm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="adm-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="adm-drawer-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <div className="adm-drawer-sub">{subtitle}</div>}
          </div>
          <button ref={closeRef} type="button" className="adm-btn adm-btn-ghost adm-btn-icon" onClick={onClose} aria-label="Close panel"><X size={18} /></button>
        </header>
        <div className="adm-drawer-body">{children}</div>
        {footer && <footer className="adm-drawer-foot">{footer}</footer>}
      </aside>
    </div>
  )
}

export function Modal({ open, title, onClose, children, footer, wide = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const titleId = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  useEscape(open, onClose)
  useEffect(() => {
    if (!open) return
    const first = boxRef.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')
    first?.focus()
  }, [open])
  if (!open) return null
  return (
    <div className="adm-overlay adm-overlay-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={boxRef} className={`adm-modal ${wide ? 'adm-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="adm-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" data-close className="adm-btn adm-btn-ghost adm-btn-icon" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </header>
        <div className="adm-modal-body">{children}</div>
        {footer && <footer className="adm-modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ chart */

export type BarDatum = { label: string; value: number; key: string }

/**
 * Compact single-series bar chart (no external chart library).
 * Hover/focus a bar to see its exact value; a hidden table is provided for screen readers.
 */
export function BarChart({ data, title, height = 140, unit = '', summary = 'total', fixedMax }: { data: BarDatum[]; title: string; height?: number; unit?: string; summary?: 'total' | 'average'; fixedMax?: number }) {
  const [active, setActive] = useState<number | null>(null)
  const max = fixedMax ?? Math.max(1, ...data.map((d) => d.value))
  const total = data.reduce((sum, d) => sum + d.value, 0)
  const tickIdx = data.length <= 1 ? [0] : [0, Math.floor((data.length - 1) / 2), data.length - 1]
  const shown = active !== null ? data[active] : null
  return (
    <figure className="adm-chart">
      <figcaption className="adm-chart-head">
        <span>{title}</span>
        <span className="adm-chart-readout" aria-live="polite">
          {shown ? <><strong>{shown.value.toLocaleString()}</strong> {unit} · {shown.label}</> : summary === 'average' ? <><strong>{data.length ? Math.round(total / data.length) : 0}{unit}</strong> average</> : <><strong>{total.toLocaleString()}</strong> total</>}
        </span>
      </figcaption>
      <div className="adm-chart-plot" style={{ height }} role="img" aria-label={summary === 'average' ? `${title}: average ${data.length ? Math.round(total / data.length) : 0}${unit} over ${data.length} items` : `${title}: ${total} total over ${data.length} periods, peak ${max}`}>
        <span className="adm-chart-max" aria-hidden="true">{max.toLocaleString()}</span>
        <div className="adm-chart-bars" onMouseLeave={() => setActive(null)}>
          {data.map((d, i) => (
            <div
              key={d.key}
              className={`adm-chart-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              title={`${d.label}: ${d.value.toLocaleString()}`}
            >
              <span className="adm-chart-bar" style={{ height: d.value === 0 ? 0 : `${Math.max(2, (d.value / max) * 100)}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="adm-chart-axis" aria-hidden="true">
        {tickIdx.map((i) => data[i] && <span key={i}>{data[i].label}</span>)}
      </div>
      <table className="adm-sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Period</th><th>Count</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.key}><td>{d.label}</td><td>{d.value}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

/** Horizontal proportion bars for small categorical breakdowns. */
export function BreakdownList({ items, emptyLabel = 'No data in this range.' }: { items: { label: string; value: number }[]; emptyLabel?: string }) {
  const total = items.reduce((s, i) => s + i.value, 0)
  if (total === 0) return <p className="adm-muted adm-small">{emptyLabel}</p>
  return (
    <ul className="adm-breakdown">
      {items.map((i) => (
        <li key={i.label}>
          <div className="adm-breakdown-row"><span>{i.label}</span><span><strong>{i.value.toLocaleString()}</strong> <span className="adm-muted">({Math.round((i.value / total) * 100)}%)</span></span></div>
          <div className="adm-breakdown-track"><span style={{ width: `${(i.value / total) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}
