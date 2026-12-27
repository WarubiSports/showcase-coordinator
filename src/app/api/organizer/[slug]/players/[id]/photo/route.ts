import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { photoResponse, photoVersions, readPhoto, removePhoto, savePhoto } from '@/lib/checkin-photo'

export const dynamic = 'force-dynamic'

// A player's check-in photo through the organizer link: show, take or retake, remove
type Context = { params: Promise<{ slug: string; id: string }> }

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
  const photo = await readPhoto(req)
  if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status })
  const { db, player } = access
  const { error } = await savePhoto(db, player.event_id, player.id, photo.bytes)
  if (error) {
    console.error('Check-in photo not saved:', error.message)
    return NextResponse.json({ error: 'The photo was not saved. Please try again.' }, { status: 500 })
  }
  const versions = await photoVersions(db, player.event_id)
  return NextResponse.json({ photo: versions?.[player.id] ?? new Date().toISOString() })
}

export async function DELETE(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const { error } = await removePhoto(access.db, access.player.event_id, access.player.id)
  if (error) return NextResponse.json({ error: 'The photo was not removed. Please try again.' }, { status: 500 })
  return NextResponse.json({ photo: null })
}
