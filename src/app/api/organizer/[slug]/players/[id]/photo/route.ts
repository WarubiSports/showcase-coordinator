import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { isOnRoster } from '@/lib/event-roster'
import { photoResponse, photoVersions, readPhoto, removePhoto, savePhoto } from '@/lib/checkin-photo'

export const dynamic = 'force-dynamic'

// A player's check-in photo through the organizer link: show, take or retake, remove
type Context = { params: Promise<{ slug: string; id: string }> }

const failed = (error: string) => NextResponse.json({ error }, { status: 500 })

export async function GET(req: NextRequest, { params }: Context) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  return photoResponse(access.db, access.player.event_id, access.player.id)
}

// Taking and removing both say which photo the phone showed (seen, empty for none): a newer one from another phone is
// shown first instead of being replaced or removed unseen
const change = async (req: NextRequest, { params }: Context, work: (access: Granted) => Promise<NextResponse>) => {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const versions = await photoVersions(access.db, access.player.event_id)
  if (!versions) return failed('The photos cannot be reached right now. Please try again.')
  const photo = versions[access.player.id]
  if (photo && photo !== req.nextUrl.searchParams.get('seen')) {
    return NextResponse.json({ error: 'There is a newer photo now. Please look at it first.', current: { photo } }, { status: 409 })
  }
  return work(access)
}
type Granted = Extract<Awaited<ReturnType<typeof organizerPlayer>>, { denied: null }>

export const POST = async (req: NextRequest, context: Context) =>
  change(req, context, async ({ db, player }) => {
    const photo = await readPhoto(req)
    if ('error' in photo) return NextResponse.json({ error: photo.error }, { status: photo.status })
    const { error } = await savePhoto(db, player.event_id, player.id, photo.bytes)
    if (error) {
      console.error('Check-in photo not saved:', error.message)
      return failed('The photo was not saved. Please try again.')
    }
    // Deleted while the photo was on its way: no photo stays behind without a player
    const member = await isOnRoster(db, player.event_id, player.id)
    if (!member.error && !member.onRoster) {
      await removePhoto(db, player.event_id, player.id)
      return NextResponse.json({ error: 'Registration not found' }, { status: 404 })
    }
    const saved = (await photoVersions(db, player.event_id))?.[player.id]
    return saved ? NextResponse.json({ photo: saved }) : failed('The photo was not saved. Please try again.')
  })

export const DELETE = async (req: NextRequest, context: Context) =>
  change(req, context, async ({ db, player }) => {
    const { error } = await removePhoto(db, player.event_id, player.id)
    return error ? failed('The photo was not removed. Please try again.') : NextResponse.json({ photo: null })
  })
