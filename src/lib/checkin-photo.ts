import { NextRequest, NextResponse } from 'next/server'
import type { createAdminClient } from '@/lib/supabase-admin'

// Check-in photos: one private storage folder on Warubi Core (migration 20261227000001) without a storage policy, so
// only this server reads or writes it, behind the organizer key. No storage link is ever handed out.
// One file per player, <event>/<player>.jpg: a retake replaces it, and the last photo counts.

type Db = ReturnType<typeof createAdminClient>

const BUCKET = 'showcase-checkin'
const MAX_BYTES = 2 * 1024 * 1024
const pathOf = (eventId: string, playerId: string) => `${eventId}/${playerId}.jpg`

// When each player's photo was taken, by player id. null when the folder did not answer: the list still works and the
// page says so.
export const photoTimes = async (db: Db, eventId: string): Promise<Record<string, string> | null> => {
  const { data, error } = await db.storage.from(BUCKET).list(eventId, { limit: 1000 })
  if (error) {
    console.error('Check-in photos not readable:', error.message)
    return null
  }
  return Object.fromEntries((data ?? []).map((f) => [f.name.replace(/\.jpg$/, ''), f.updated_at ?? f.created_at ?? '']))
}

export const photoResponse = async (db: Db, eventId: string, playerId: string): Promise<NextResponse> => {
  const { data, error } = await db.storage.from(BUCKET).download(pathOf(eventId, playerId))
  if (error || !data) return NextResponse.json({ error: 'No photo' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
  return new NextResponse(await data.arrayBuffer(), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

export const savePhoto = async (db: Db, eventId: string, playerId: string, bytes: Uint8Array): Promise<boolean> => {
  const { error } = await db.storage.from(BUCKET).upload(pathOf(eventId, playerId), bytes, { contentType: 'image/jpeg', upsert: true, cacheControl: '0' })
  if (error) console.error('Check-in photo not saved:', error.message)
  return !error
}

// Also true when there was no photo
export const removePhoto = async (db: Db, eventId: string, playerId: string): Promise<boolean> => {
  const { error } = await db.storage.from(BUCKET).remove([pathOf(eventId, playerId)])
  if (error) console.error('Check-in photo not removed:', error.message)
  return !error
}

// The page sends a small JPEG it drew itself (no camera data in it). Anything else, or one cut off on the way, is refused.
export const readPhoto = async (req: NextRequest): Promise<{ bytes: Uint8Array } | { error: string; status: number }> => {
  const tooLarge = { error: 'The photo is too large', status: 413 }
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return tooLarge
  const b = new Uint8Array(await req.arrayBuffer())
  if (b.length > MAX_BYTES) return tooLarge
  const isWhole = b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9
  return isWhole ? { bytes: b } : { error: 'Please send a photo', status: 400 }
}
