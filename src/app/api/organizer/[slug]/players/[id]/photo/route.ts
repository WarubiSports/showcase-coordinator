import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { photoResponse, readPhoto, removePhoto, savePhoto } from '@/lib/checkin-photo'

export const dynamic = 'force-dynamic'

// A player's check-in photo through the organizer link: show, take or retake, remove
type Context = { params: Promise<{ slug: string; id: string }> }

const notSaved = () => NextResponse.json({ error: 'That did not work. Please try again.' }, { status: 500 })

export async function GET(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  return access.denied ?? photoResponse(access.db, access.player.event_id, access.player.id)
}

export async function POST(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const photo = await readPhoto(req)
  if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status })
  const saved = await savePhoto(access.db, access.player.event_id, access.player.id, photo.bytes)
  return saved ? NextResponse.json({ photo: new Date().toISOString() }) : notSaved()
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  return (await removePhoto(access.db, access.player.event_id, access.player.id)) ? NextResponse.json({ photo: null }) : notSaved()
}
