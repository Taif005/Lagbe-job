import { useEffect, useId, useRef, useState } from 'react'
import { Camera, Check, Loader2, Trash2, Upload, X } from 'lucide-react'
import { db, errorMessage } from './lib'
import { Avatar } from './ui'
import type { ConfirmOptions, ConfirmResult, ToastType } from './hooks'
import {
  looksLikeImage, newPicturePath, ownPicturePath, PICTURE_ACCEPT, PROFILE_PICTURE_BUCKET, pictureType, validatePicture,
} from '../lib/profilePicture'

/* Profile picture upload for applicants and recruiters.
 * - Files go to the public "profile-pictures" bucket under "<user id>/…"
 *   (Storage policies from migration 010 only allow writing your own folder).
 * - The public URL is saved in the existing profiles.profile_photo_url column;
 *   only that one column is updated.
 * - The previous file is removed after a successful replace or remove. */

type Props = {
  userId: string
  name: string | null | undefined
  url: string | null | undefined
  /** Reload the signed-in profile so headers and other avatars update. */
  onChanged: () => Promise<void>
  toast: (message: string, type?: ToastType) => void
  confirm: (options: ConfirmOptions) => Promise<ConfirmResult>
}

type Status = { type: 'success' | 'error'; text: string } | null

export function ProfilePicture({ userId, name, url, onChanged, toast, confirm }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const helpId = useId()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null)
  const [status, setStatus] = useState<Status>(null)

  // Free the temporary preview URL when it is replaced or the page closes.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '')
  const hasPicture = !!url

  const pick = () => { setStatus(null); inputRef.current?.click() }

  const onFile = async (f: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '' // allow choosing the same file again
    if (!f) return
    const problem = validatePicture(f)
    if (problem) { setStatus({ type: 'error', text: problem }); return }
    const type = pictureType(f)!
    const head = new Uint8Array(await f.slice(0, 12).arrayBuffer())
    if (!looksLikeImage(head, type)) { setStatus({ type: 'error', text: 'This file is not a valid JPG, PNG or WebP image.' }); return }
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setStatus(null)
  }

  const cancel = () => { setFile(null); setPreview(null); setStatus(null) }

  const removeOldFile = async (oldUrl: string | null | undefined) => {
    const oldPath = ownPicturePath(oldUrl, supabaseUrl, userId)
    if (!oldPath) return
    // Best effort: the profile is already correct even if this fails.
    await db().storage.from(PROFILE_PICTURE_BUCKET).remove([oldPath]).catch(() => undefined)
  }

  const upload = async () => {
    if (!file || busy) return
    const type = pictureType(file)!
    const path = newPicturePath(userId, type, crypto.randomUUID())
    const client = db()
    setBusy('upload')
    setStatus(null)
    try {
      const { error: upErr } = await client.storage.from(PROFILE_PICTURE_BUCKET).upload(path, file, { contentType: type, upsert: false, cacheControl: '3600' })
      if (upErr) throw upErr
      const publicUrl = client.storage.from(PROFILE_PICTURE_BUCKET).getPublicUrl(path).data.publicUrl
      const { data, error } = await client.from('profiles').update({ profile_photo_url: publicUrl }).eq('id', userId).select('id').maybeSingle()
      if (error || !data) {
        await client.storage.from(PROFILE_PICTURE_BUCKET).remove([path]).catch(() => undefined) // don't leave an orphan
        throw error ?? new Error('Your profile could not be updated.')
      }
      await removeOldFile(url)
      await onChanged()
      setFile(null); setPreview(null)
      setStatus({ type: 'success', text: hasPicture ? 'Profile picture updated.' : 'Profile picture uploaded.' })
      toast(hasPicture ? 'Profile picture updated.' : 'Profile picture uploaded.', 'success')
    } catch (e) {
      const msg = friendly(e)
      setStatus({ type: 'error', text: msg })
      toast(msg, 'error')
    } finally { setBusy(null) }
  }

  const remove = async () => {
    if (!hasPicture || busy) return
    const { confirmed } = await confirm({ title: 'Remove profile picture', message: 'Remove your profile picture? Your initials will be shown instead.', confirmLabel: 'Remove picture', danger: true })
    if (!confirmed) return
    setBusy('remove')
    setStatus(null)
    try {
      const { data, error } = await db().from('profiles').update({ profile_photo_url: null }).eq('id', userId).select('id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Your profile could not be updated.')
      await removeOldFile(url)
      await onChanged()
      setStatus({ type: 'success', text: 'Profile picture removed.' })
      toast('Profile picture removed.', 'success')
    } catch (e) {
      const msg = friendly(e)
      setStatus({ type: 'error', text: msg })
      toast(msg, 'error')
    } finally { setBusy(null) }
  }

  return (
    <section className="adm-pic" aria-label="Profile picture">
      <div className="adm-pic-frame">
        {preview
          ? <img className="adm-pic-preview" src={preview} alt="Preview of your new profile picture" />
          : <Avatar name={name} url={url} size={96} />}
        {busy && <span className="adm-pic-busy" aria-hidden="true"><Loader2 size={22} className="adm-spin" /></span>}
      </div>
      <div className="adm-pic-body">
        <strong>{preview ? 'Preview — not saved yet' : hasPicture ? 'Your profile picture' : 'No profile picture yet'}</strong>
        <span id={helpId} className="adm-muted adm-small">JPG, PNG or WebP, up to 5 MB. Visible to recruiters, administrators and anyone with the image link.</span>
        <input ref={inputRef} type="file" accept={PICTURE_ACCEPT} className="adm-sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e.target.files?.[0])} />
        <div className="adm-btn-row">
          {preview ? (
            <>
              <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" disabled={!!busy} onClick={() => void upload()}>
                {busy === 'upload' ? <><Loader2 size={13} className="adm-spin" /> Uploading…</> : <><Check size={13} /> Save picture</>}
              </button>
              <button type="button" className="adm-btn adm-btn-sm" disabled={!!busy} onClick={pick}><Camera size={13} /> Choose another</button>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" disabled={!!busy} onClick={cancel}><X size={13} /> Cancel</button>
            </>
          ) : (
            <>
              <button type="button" className="adm-btn adm-btn-sm" disabled={!!busy} onClick={pick} aria-describedby={helpId}>
                {hasPicture ? <><Camera size={13} /> Change picture</> : <><Upload size={13} /> Upload picture</>}
              </button>
              {hasPicture && (
                <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm adm-btn-danger" disabled={!!busy} onClick={() => void remove()}>
                  {busy === 'remove' ? <><Loader2 size={13} className="adm-spin" /> Removing…</> : <><Trash2 size={13} /> Remove</>}
                </button>
              )}
            </>
          )}
        </div>
        {status && <p className={`adm-pic-status is-${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>{status.text}</p>}
      </div>
    </section>
  )
}

function friendly(e: unknown): string {
  const raw = errorMessage(e)
  if (/bucket not found/i.test(raw)) return 'Picture uploads are not set up yet. An administrator needs to run migration 010 (see PROFILE_PICTURES_SETUP.md).'
  if (/mime type|invalid_mime|not supported/i.test(raw)) return 'Please choose a JPG, PNG or WebP image.'
  if (/exceeded the maximum|too large|payload too large|413/i.test(raw)) return 'This image is larger than 5 MB.'
  if (/row-level security|unauthorized|403/i.test(raw)) return 'You are not allowed to upload this picture. Please sign in again.'
  return `Could not save your picture: ${raw}`
}
