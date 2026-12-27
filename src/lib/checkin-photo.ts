import { NextRequest, NextResponse } from 'next/server'
import type { createAdminClient } from '@/lib/supabase-admin'

// Check-in photos: one private storage folder on Warubi Core (migration 20261227000001), no storage policy, so only
// this server reads or writes it. No public or signed storage link is ever handed out; each route that serves a photo
// checks the organizer key or the staff login first.
//
// A photo is never overwritten. Its file is named after the player and the photo it replaces
// (<event>/<player>.<id of the photo before, or "first">.jpg), and storage takes each name only once: when two phones
// retake the same photo in the same moment, exactly one gets through and the other is told.

type Db = ReturnType<typeof createAdminClient>
interface StoredPhoto { id: string; name: string; created_at: string }

const BUCKET = 'showcase-checkin'
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024

const filesOf = async (db: Db, eventId: string, playerId = ''): Promise<StoredPhoto[] | null> => {
  const { data, error } = await db.storage.from(BUCKET).list(eventId, { limit: 1000, search: playerId })
  if (error) {
    console.error('Check-in photos not readable:', error.message)
    return null
  }
  return (data ?? []).filter((f) => f.id && f.name.endsWith('.jpg')) as StoredPhoto[]
}

// The current photo of each player: the newest one that no other file replaces
const currentOf = (files: StoredPhoto[]): Record<string, StoredPhoto> => {
  const replaced = new Set(files.map((f) => f.name.split('.')[1]))
  const latest = files.filter((f) => !replaced.has(f.id)).sort((a, b) => a.created_at.localeCompare(b.created_at))
  return Object.fromEntries(latest.map((f) => [f.name.split('.')[0], f]))
}

// Which players of the event have a photo, with its id (changes the address, so a retake shows at once). null when the
// photo folder did not answer: the list still works, and the page says so instead of showing everyone without a photo.
export const photoVersions = async (db: Db, eventId: string): Promise<Record<string, string> | null> => {
  const files = await filesOf(db, eventId)
  return files && Object.fromEntries(Object.entries(currentOf(files)).map(([playerId, f]) => [playerId, f.id]))
}

export const photoResponse = async (db: Db, eventId: string, playerId: string): Promise<NextResponse> => {
  const refuse = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
  const files = await filesOf(db, eventId, playerId)
  if (!files) return refuse('The photos cannot be reached right now', 503)
  const photo = currentOf(files)[playerId]
  if (!photo) return refuse('No photo', 404)
  const { data, error } = await db.storage.from(BUCKET).download(`${eventId}/${photo.name}`)
  if (error || !data) return refuse('The photo cannot be reached right now', 503)
  return new NextResponse(await data.arrayBuffer(), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

const drop = async (db: Db, eventId: string, files: StoredPhoto[]): Promise<boolean> => {
  if (files.length === 0) return true
  const { error } = await db.storage.from(BUCKET).remove(files.map((f) => `${eventId}/${f.name}`))
  if (error) console.error('Check-in photos not removed:', error.message)
  return !error
}

// changed: another phone took or removed a photo since; photo is the one there now (null: none)
export type PhotoChange = { status: 'done' | 'changed'; photo: string | null } | { status: 'failed' }

// seen: the photo the phone showed when the organizer decided (null: none)
export const savePhoto = async (db: Db, eventId: string, playerId: string, seen: string | null, bytes: Uint8Array): Promise<PhotoChange> => {
  const before = await filesOf(db, eventId, playerId)
  if (!before) return { status: 'failed' }
  const current = currentOf(before)[playerId]?.id ?? null
  if (current !== seen) return { status: 'changed', photo: current }

  const path = `${eventId}/${playerId}.${seen ?? 'first'}.jpg`
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg', upsert: false, cacheControl: '0' })
  const after = await filesOf(db, eventId, playerId)
  const now = after && (currentOf(after)[playerId]?.id ?? null)
  if (error) {
    // The name was taken: another phone was faster by a moment
    if (after && now !== current) return { status: 'changed', photo: now }
    console.error('Check-in photo not saved:', error.message)
    return { status: 'failed' }
  }
  // Taken and retaken elsewhere while this one was on its way, so its name was free again: the other one stays
  const known = new Set(before.map((f) => f.id))
  const mine = after?.filter((f) => `${eventId}/${f.name}` === path) ?? []
  const other = after && currentOf(after.filter((f) => !known.has(f.id) && !mine.includes(f)))[playerId]
  if (other) {
    await drop(db, eventId, mine)
    return { status: 'changed', photo: other.id }
  }
  await drop(db, eventId, before)
  return now ? { status: 'done', photo: now } : { status: 'failed' }
}

// Without seen (a player is deleted): whatever is there
export const removePhotos = async (db: Db, eventId: string, playerId: string, seen?: string | null): Promise<PhotoChange> => {
  const files = await filesOf(db, eventId, playerId)
  if (!files) return { status: 'failed' }
  const current = currentOf(files)[playerId]?.id ?? null
  if (seen !== undefined && current && current !== seen) return { status: 'changed', photo: current }
  return (await drop(db, eventId, files)) ? { status: 'done', photo: null } : { status: 'failed' }
}

// What a phone writes into a JPEG besides the picture: Exif and XMP (place, device, time), IPTC, comments. The colour
// profile (E2) and Adobe's colour marker (EE) belong to the picture.
const isExtra = (marker: number) => marker === 0xfe || (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2 && marker !== 0xee)
const isFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
const [SCAN, END] = [0xda, 0xd9]

// The JPEG without those extras, from its first byte to its end mark; null when it is not a JPEG, holds no picture or
// was cut off on the way
export const plainJpeg = (b: Uint8Array): Uint8Array | null => {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null
  const parts = [b.subarray(0, 2)]
  let hasFrame = false
  let hasPicture = false
  let at = 2
  while (at + 2 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]
    if (marker === 0xff) {
      at++ // a filler before a marker
      continue
    }
    if (marker === END) return hasPicture ? new Uint8Array(Buffer.concat([...parts, b.subarray(at, at + 2)])) : null
    let end = at + 2 + ((b[at + 2] << 8) | b[at + 3])
    if (!(end >= at + 4 && end <= b.length)) return null
    hasFrame ||= isFrame(marker)
    if (marker === SCAN) {
      // The picture's data runs to the next real marker: FF00 is a plain FF, FFD0 to FFD7 are restarts inside it
      const start = end
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1] >= 0xd0 && b[end + 1] <= 0xd7))) end++
      hasPicture ||= hasFrame && end > start
    }
    if (!isExtra(marker)) parts.push(b.subarray(at, end))
    at = end
  }
  return null
}

// The page sends a small JPEG it drew itself; whatever else a caller sends is refused or stripped here
export const readPhoto = async (req: NextRequest): Promise<{ bytes: Uint8Array } | { error: string; status: number }> => {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return { error: 'The photo is too large', status: 413 }
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.length > MAX_PHOTO_BYTES) return { error: 'The photo is too large', status: 413 }
  const plain = plainJpeg(bytes)
  return plain ? { bytes: plain } : { error: 'Please send a photo', status: 400 }
}
