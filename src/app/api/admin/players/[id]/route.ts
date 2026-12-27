import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { adminAuthError } from '@/lib/admin-auth'
import { UUID } from '@/lib/checkin'
import { removePhotos } from '@/lib/checkin-photo'

// Admin player update + delete. Protected by the admin basic auth in middleware.

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = adminAuthError(req)
  if (denied) return denied
  const { id } = await params
  const updates = await req.json()
  delete updates.id
  delete updates.created_at

  const { data, error } = await createAdminClient()
    .from('showcase_players')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = adminAuthError(req)
  if (denied) return denied
  const { id } = await params
  const db = createAdminClient()
  const { data: player, error: readError } = await db.from('showcase_players').select('event_id').eq('id', id).maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  // The check-in photo goes first: were it left behind, nobody could find it anymore
  if (player) {
    if ((await removePhotos(db, player.event_id, id)).status === 'failed') {
      return NextResponse.json({ error: 'The photo could not be removed, so nothing was deleted. Please try again.' }, { status: 500 })
    }
    const { error } = await db.from('showcase_players').delete().eq('id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  // And once more, for a photo that was on its way in that moment. The page names the event, so a second try gets here
  // although the player is gone.
  const eventId = player?.event_id ?? req.nextUrl.searchParams.get('event_id')
  if (UUID.test(id) && UUID.test(eventId ?? '') && (await removePhotos(db, eventId, id)).status !== 'done') {
    return NextResponse.json({ error: 'The player is deleted, but a photo may still be there. Please delete once more.' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
