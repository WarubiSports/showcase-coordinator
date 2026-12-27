import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { parseCheckinUpdate } from '@/lib/checkin'

// Check-in changes from the organizer link: paid or not, shirt number, parent contact. Nothing else.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const { db, player } = access
  const parsed = parseCheckinUpdate(await req.json().catch(() => null))
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { values } = parsed

  // One shirt number per player and day: the number is how the notes find the right player
  if (typeof values.jersey_number === 'number') {
    const { data: taken, error } = await db
      .from('showcase_players')
      .select('name')
      .eq('event_id', player.event_id)
      .eq('jersey_number', values.jersey_number)
      .neq('id', player.id)
      .limit(1)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (taken?.length) return NextResponse.json({ error: `Number ${values.jersey_number} is already taken by ${taken[0].name}` }, { status: 409 })
  }

  const { data, error } = await db
    .from('showcase_players')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', player.id)
    .eq('event_id', player.event_id)
    .select('id, payment_status, jersey_number, parent_name, parent_email, parent_phone')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Registration not found' }, { status: 404 })
  return NextResponse.json(data)
}
