import { NextRequest, NextResponse } from 'next/server'
import type { createAdminClient } from '@/lib/supabase-admin'

// Check-in photos: one private storage folder on Warubi Core (migration 20261227000001), no storage policy, so only
// this server reads or writes it. No public or signed storage link is ever handed out; each route that serves a photo
// checks the organizer key or the staff login first.

type Db = ReturnType<typeof createAdminClient>

const BUCKET = 'showcase-checkin'
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024
const pathOf = (eventId: string, playerId: string) => `${eventId}/${playerId}.jpg`

// Which players of the event have a photo, with the time it was taken (changes the address, so a retake shows at
// once). null when the photo folder did not answer: the list still works, and the page says so instead of showing
// everyone without a photo.
export const photoVersions = async (db: Db, eventId: string): Promise<Record<string, string> | null> => {
  const { data, error } = await db.storage.from(BUCKET).list(eventId, { limit: 1000 })
  if (error) {
    console.error('Check-in photos not readable:', error.message)
    return null
  }
  return Object.fromEntries((data ?? []).filter((f) => f.name.endsWith('.jpg')).map((f) => [f.name.slice(0, -4), f.updated_at ?? f.created_at ?? '1']))
}

export const photoResponse = async (db: Db, eventId: string, playerId: string): Promise<NextResponse> => {
  const { data, error } = await db.storage.from(BUCKET).download(pathOf(eventId, playerId))
  if (error || !data) return NextResponse.json({ error: 'No photo' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new NextResponse(await data.arrayBuffer(), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  })
}

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

// The page sends a small JPEG it drew itself (so no camera location data comes along); anything else is refused
export const readPhoto = async (req: NextRequest): Promise<{ bytes: Uint8Array } | { error: string; status: number }> => {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return { error: 'The photo is too large', status: 413 }
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (bytes.length > MAX_PHOTO_BYTES) return { error: 'The photo is too large', status: 413 }
  return isJpeg(bytes) ? { bytes } : { error: 'Please send a photo', status: 400 }
}

export const savePhoto = (db: Db, eventId: string, playerId: string, bytes: Uint8Array) =>
  db.storage.from(BUCKET).upload(pathOf(eventId, playerId), bytes, { contentType: 'image/jpeg', upsert: true, cacheControl: '0' })

export const removePhoto = (db: Db, eventId: string, playerId: string) => db.storage.from(BUCKET).remove([pathOf(eventId, playerId)])
