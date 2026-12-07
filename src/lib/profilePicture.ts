// Profile picture rules shared by the upload component and the tests.
// The Storage bucket (migration 010) enforces the same type and size limits
// on the server, so these checks only give users a faster, clearer message.

export const PROFILE_PICTURE_BUCKET = 'profile-pictures'
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024
export const PICTURE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export const PICTURE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

const EXT_TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

/** Type from the browser's MIME type, or from the extension when the browser gives none. */
export function pictureType(file: { name: string; type: string }): string | null {
  if (file.type) return PICTURE_TYPES[file.type] ? file.type : null
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  return EXT_TYPES[ext] ?? null
}

/** Returns an error message, or null when the file is acceptable. */
export function validatePicture(file: { name: string; type: string; size: number } | null | undefined): string | null {
  if (!file) return 'Choose an image to upload.'
  if (!pictureType(file)) return 'Please choose a JPG, PNG or WebP image.'
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_PICTURE_BYTES) return `This image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The maximum is 5 MB.`
  return null
}

/** Checks the file's first bytes, so a renamed non-image is rejected before upload. */
export function looksLikeImage(bytes: Uint8Array, type: string): boolean {
  const at = (i: number, ...v: number[]) => v.every((b, k) => bytes[i + k] === b)
  if (type === 'image/jpeg') return at(0, 0xff, 0xd8, 0xff)
  if (type === 'image/png') return at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  if (type === 'image/webp') return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)
  return false
}

/** Storage path for a new upload: "<user id>/<random>.<ext>" (unique, so browsers never show a stale cached image). */
export function newPicturePath(userId: string, type: string, random: string): string {
  return `${userId}/${random}.${PICTURE_TYPES[type] ?? 'img'}`
}

/**
 * If `url` points at one of this user's own files in the profile-pictures
 * bucket, return its Storage path (so the old file can be removed when the
 * picture is replaced). Links to anything else return null and are never
 * deleted.
 */
export function ownPicturePath(url: string | null | undefined, supabaseUrl: string, userId: string): string | null {
  if (!url || !supabaseUrl || !userId) return null
  const base = `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${PROFILE_PICTURE_BUCKET}/`
  if (!url.startsWith(base)) return null
  const path = decodeURIComponent(url.slice(base.length).split('?')[0])
  if (!path.startsWith(`${userId}/`) || path.includes('..') || path.split('/').length !== 2) return null
  return path
}
