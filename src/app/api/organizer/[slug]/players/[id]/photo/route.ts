import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { isOnRoster } from '@/lib/event-roster'
import { photoResponse, readPhoto, removePhotos, savePhoto, type PhotoChange } from '@/lib/checkin-photo'

export const dynamic = 'force-dynamic'

// A player's check-in photo through the organizer link: show, take or retake, remove. Taking and removing say which
// photo the phone showed (seen, empty for none); when another phone was faster, its photo is shown first.
type Context = { params: Promise<{ slug: string; id: string }> }

const seenIn = (req: NextRequest) => req.nextUrl.searchParams.get('seen') || null

const answer = (result: PhotoChange) => {
  if (result.status === 'done') return NextResponse.json({ photo: result.photo })
  if (result.status === 'failed') return NextResponse.json({ error: 'That was not confirmed. Please try again.' }, { status: 500 })
  const error = result.photo ? 'Another photo was saved in the meantime.' : 'The photo was removed in the meantime.'
  return NextResponse.json({ error, current: { photo: result.photo } }, { status: 409 })
}

export async function GET(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  return photoResponse(access.db, access.player.event_id, access.player.id)
}

export async function POST(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const { db, player } = access
  const photo = await readPhoto(req)
  if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status })
  const result = await savePhoto(db, player.event_id, player.id, seenIn(req), photo.bytes)
  // Deleted while the photo was on its way: no photo stays behind without a player
  const member = await isOnRoster(db, player.event_id, player.id)
  if (member.error || member.onRoster) return answer(result)
  const cleared = await removePhotos(db, player.event_id, player.id)
  if (cleared.status === 'done') return NextResponse.json({ error: 'Registration not found' }, { status: 404 })
  console.error(`Check the photo folder ${player.event_id} for deleted player ${player.id}`)
  return NextResponse.json({ error: 'This player was deleted, but the photo could not be removed. Please tell Warubi.' }, { status: 500 })
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  return answer(await removePhotos(access.db, access.player.event_id, access.player.id, seenIn(req)))
}
