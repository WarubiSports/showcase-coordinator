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
  const { data, error } = await db.from('showcase_players').delete().eq('id', id).select('event_id').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // The check-in photo goes with the player
  if (data) {
    const { error: photoError } = await removePhoto(db, data.event_id, id)
    if (photoError) console.error('Check-in photo not removed with the player:', photoError.message)
  }
  return NextResponse.json({ success: true })
}
