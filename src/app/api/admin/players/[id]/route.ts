import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { adminAuthError } from '@/lib/admin-auth'
import { removePhoto } from '@/lib/checkin-photo'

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
  // The check-in photo goes first: left behind without its player, nobody would find it anymore
  const { data: player, error: readError } = await db.from('showcase_players').select('event_id').eq('id', id).maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  if (player && !(await removePhoto(db, player.event_id, id))) {
    return NextResponse.json({ error: 'The photo could not be removed, so nothing was deleted. Please try again.' }, { status: 500 })
  }
  const { error } = await db.from('showcase_players').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}
