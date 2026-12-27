import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { adminAuthError } from '@/lib/admin-auth'
import { removePhotos } from '@/lib/checkin-photo'

// Admin player update + delete. Protected by the admin basic auth in middleware.

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = adminAuthError(req)
  if (denied) return denied
  const { id } = await params
  // expected: what the page showed for a test score, which the testers write too (/invites/tests)
  const { expected, ...updates } = await req.json()
  delete updates.id
  delete updates.created_at

  let update = createAdminClient()
    .from('showcase_players')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', id)
  for (const [field, was] of Object.entries(expected ?? {})) update = was === null ? update.is(field, null) : update.eq(field, was)
  const { data, error } = await update.select().maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Changed by someone else in the meantime. Please reload the page.' }, { status: 409 })
  return NextResponse.json(data)
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = adminAuthError(req)
  if (denied) return denied
  const { id } = await params
  const db = createAdminClient()
  const { data: player, error: readError } = await db.from('showcase_players').select('event_id').eq('id', id).maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  if (!player) return NextResponse.json({ success: true })
  // The check-in photo goes first: were it left behind, nobody could find it anymore. And once more afterwards, for a
  // photo that was on its way during the delete (an upload that ends later finds no player and removes itself).
  const first = await removePhotos(db, player.event_id, id)
  if (first.status === 'failed') return NextResponse.json({ error: 'The photo could not be removed, so nothing was deleted. Please try again.' }, { status: 500 })
  const { error } = await db.from('showcase_players').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const late = await removePhotos(db, player.event_id, id)
  if (late.status === 'failed') {
    console.error(`Check the photo folder ${player.event_id} for player ${id}`)
    return NextResponse.json({ error: 'The player is deleted, but the photo folder did not answer. A photo taken in that moment may still be there.' }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
