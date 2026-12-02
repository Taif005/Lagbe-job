import { useCallback, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import type { ConfirmOptions, ConfirmResult, ToastType } from './hooks'
import { Modal } from './ui'

type Toast = { id: number; message: string; type: ToastType }
type PendingConfirm = ConfirmOptions & { resolve: (r: ConfirmResult) => void }

/**
 * Toast notifications + promise-based confirmation dialog shared by the
 * admin and recruiter dashboards. Render `element` once inside the `.adm` root.
 */
export function useFeedback(): {
  toast: (message: string, type?: ToastType) => void
  confirm: (options: ConfirmOptions) => Promise<ConfirmResult>
  element: ReactNode
} {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [input, setInput] = useState('')
  const nextId = useRef(0)

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++nextId.current
    setToasts((t) => [...t.slice(-3), { id, message, type }])
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 8000 : 4500)
  }, [])

  const confirm = useCallback((options: ConfirmOptions) => new Promise<ConfirmResult>((resolve) => {
    setInput('')
    setPending({ ...options, resolve })
  }), [])

  const close = (confirmed: boolean) => {
    pending?.resolve({ confirmed, input: input.trim() })
    setPending(null)
  }

  const element = (
    <>
      <Modal
        open={!!pending}
        title={pending?.title ?? ''}
        onClose={() => close(false)}
        footer={pending && (
          <>
            <button type="button" className="adm-btn" onClick={() => close(false)}>Cancel</button>
            <button
              type="button"
              className={`adm-btn ${pending.danger ? 'adm-btn-danger' : 'adm-btn-primary'}`}
              disabled={(!!pending.requireText && input.trim() !== pending.requireText) || (!!pending.inputRequired && !input.trim())}
              onClick={() => close(true)}
            >
              {pending.confirmLabel ?? 'Confirm'}
            </button>
          </>
        )}
      >
        {pending && (
          <div className="adm-confirm">
            {pending.danger && <span className="adm-confirm-icon"><AlertTriangle size={20} /></span>}
            <div>
              <p>{pending.message}</p>
              {(pending.requireText || pending.inputLabel) && (
                <label className="adm-field">
                  <span>{pending.requireText ? <>Type <code>{pending.requireText}</code> to confirm</> : pending.inputLabel}</span>
                  <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} autoComplete="off" />
                </label>
              )}
            </div>
          </div>
        )}
      </Modal>

      <div className="adm-toasts" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`adm-toast adm-toast-${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            {t.type === 'success' ? <CheckCircle2 size={16} /> : t.type === 'error' ? <AlertTriangle size={16} /> : <Info size={16} />}
            <span>{t.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}><X size={14} /></button>
          </div>
        ))}
      </div>
    </>
  )

  return { toast, confirm, element }
}
