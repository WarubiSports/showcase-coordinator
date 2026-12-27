import { NextRequest, NextResponse } from 'next/server'
import { organizerPlayer } from '@/lib/organizer-player'
import { loadRoster } from '@/lib/event-roster'
import { CHECKIN_FIELDS, parseCheckinUpdate, type CheckinField } from '@/lib/checkin'

const COLUMNS = ['id', ...CHECKIN_FIELDS].join(', ')

// Check-in changes from the organizer link: paid or not, shirt number, parent contact. Nothing else.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  const access = await organizerPlayer(req, slug, id)
  if (access.denied) return access.denied
  const { db, player } = access
  const parsed = parseCheckinUpdate(await req.json().catch(() => null))
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { values, seen } = parsed

  // One shirt number per player and day: the number is how the notes find the right player
  if (typeof values.jersey_number === 'number') {
    const { players, error } = await loadRoster(db, player.event_id, 'id, name, jersey_number')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const taken = players.find((p) => p.jersey_number === values.jersey_number && p.id !== player.id)
    if (taken) return NextResponse.json({ error: `Number ${values.jersey_number} is already taken by ${taken.name}` }, { status: 409 })
  }

  // One statement, and only while each changed field still holds what the phone showed
  let update = db
    .from('showcase_players')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', player.id)
    .eq('event_id', player.event_id)
  for (const [field, was] of Object.entries(seen)) update = was === null ? update.is(field, null) : update.eq(field, was)
  const { data, error } = await update.select(COLUMNS).maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (data) return NextResponse.json(data)

  // Changed in between. The same values are fine (a save whose answer got lost, or two phones doing the same).
  const { data: now, error: readError } = await db.from('showcase_players').select(COLUMNS).eq('id', player.id).maybeSingle()
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })
  if (!now) return NextResponse.json({ error: 'Registration not found' }, { status: 404 })
  const current = now as unknown as Record<CheckinField, unknown>
  if (Object.entries(values).every(([field, value]) => current[field as CheckinField] === value)) return NextResponse.json(current)
  return NextResponse.json({ error: 'Changed on another phone in the meantime. Please check and save again.', current }, { status: 409 })
}
