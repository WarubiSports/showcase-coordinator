import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { adminOrStaffAuth } from '@/lib/staff-auth'
import { isOnRoster } from '@/lib/event-roster'
import { photoResponse } from '@/lib/checkin-photo'
import { UUID } from '@/lib/checkin'

export const dynamic = 'force-dynamic'

// A player's check-in photo for the staff test page, behind the same login as the page
export async function GET(req: NextRequest) {
  const { denied } = await adminOrStaffAuth(req)
  if (denied) return denied
  const eventId = req.nextUrl.searchParams.get('event_id') ?? ''
  const playerId = req.nextUrl.searchParams.get('player_id') ?? ''
  if (!UUID.test(eventId) || !UUID.test(playerId)) return NextResponse.json({ error: 'event_id and player_id required' }, { status: 400 })
  const db = createAdminClient()
  const { onRoster, error } = await isOnRoster(db, eventId, playerId)
  if (error) return NextResponse.json({ error: 'Foto ist gerade nicht erreichbar' }, { status: 503 })
  if (!onRoster) return NextResponse.json({ error: 'Spieler ist nicht im Kader dieses Events' }, { status: 404 })
  return photoResponse(db, eventId, playerId)
}
