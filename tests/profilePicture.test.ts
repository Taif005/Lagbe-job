// Unit tests for profile picture validation and Storage path helpers.
// Run with:  npm.cmd test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { looksLikeImage, MAX_PICTURE_BYTES, newPicturePath, ownPicturePath, pictureType, validatePicture } from '../src/lib/profilePicture.ts'

test('accepts JPEG, PNG and WebP up to 5 MB', () => {
  assert.equal(validatePicture({ name: 'me.jpg', type: 'image/jpeg', size: 1000 }), null)
  assert.equal(validatePicture({ name: 'me.png', type: 'image/png', size: MAX_PICTURE_BYTES }), null)
  assert.equal(validatePicture({ name: 'me.webp', type: 'image/webp', size: 10 }), null)
  assert.equal(validatePicture({ name: 'ME.JPEG', type: '', size: 10 }), null, 'falls back to the extension')
})

test('rejects other types, empty and oversized files', () => {
  assert.match(validatePicture({ name: 'a.gif', type: 'image/gif', size: 10 })!, /JPG, PNG or WebP/)
  assert.match(validatePicture({ name: 'a.svg', type: 'image/svg+xml', size: 10 })!, /JPG, PNG or WebP/)
  assert.match(validatePicture({ name: 'cv.pdf', type: 'application/pdf', size: 10 })!, /JPG, PNG or WebP/)
  assert.match(validatePicture({ name: 'a.png', type: 'image/png', size: 0 })!, /empty/)
  assert.match(validatePicture({ name: 'a.png', type: 'image/png', size: MAX_PICTURE_BYTES + 1 })!, /maximum is 5 MB/)
  assert.ok(validatePicture(null))
  assert.equal(pictureType({ name: 'x.jpg', type: 'image/gif' }), null, 'a wrong MIME type is not rescued by the extension')
})

test('checks file signatures', () => {
  assert.equal(looksLikeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'), true)
  assert.equal(looksLikeImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'), true)
  assert.equal(looksLikeImage(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), 'image/webp'), true)
  assert.equal(looksLikeImage(new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'image/png'), false, 'a PDF renamed to .png')
})

test('paths live in the user folder and old files are only deleted if they are the user’s own', () => {
  const sb = 'https://abc.supabase.co'
  const uid = '11111111-1111-1111-1111-111111111111'
  assert.equal(newPicturePath(uid, 'image/png', 'r1'), `${uid}/r1.png`)
  const own = `${sb}/storage/v1/object/public/profile-pictures/${uid}/r1.png`
  assert.equal(ownPicturePath(own, sb, uid), `${uid}/r1.png`)
  assert.equal(ownPicturePath(`${own}?t=1`, sb + '/', uid), `${uid}/r1.png`)
  assert.equal(ownPicturePath(`${sb}/storage/v1/object/public/profile-pictures/someone-else/r1.png`, sb, uid), null)
  assert.equal(ownPicturePath('https://example.com/me.png', sb, uid), null)
  assert.equal(ownPicturePath(`${sb}/storage/v1/object/public/profile-pictures/${uid}/../x.png`, sb, uid), null)
  assert.equal(ownPicturePath(null, sb, uid), null)
})
