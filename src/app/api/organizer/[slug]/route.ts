import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { isValidOrganizerKey, organizerSlugs } from '@/lib/organizer-link'
import { getEventOverride } from '@/lib/event-overrides'
import { photoVersions } from '@/lib/checkin-photo'
import { loadRoster } from '@/lib/event-roster'

const COLUMNS =
  'id, name, email, phone, birth_year, position, club, country, parent_name, parent_email, parent_phone, jersey_number, payment_status, registered_at, created_at'

export const dynamic = 'force-dynamic'

// Registrations for the organizer view. Public route; access = valid organizer key for the slug.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!isValidOrganizerKey(slug, req.nextUrl.searchParams.get('key'))) {
    return NextResponse.json({ error: 'Invalid or expired link' }, { status: 403 })
  }

  const db = createAdminClient()
  const { data: events, error: eventsError } = await db
    .from('showcase_events')
    .select('id, slug, name, start_date, start_time, end_time, location, price, currency')
    .in('slug', organizerSlugs(slug))
    .order('start_date')
  if (eventsError) return NextResponse.json({ error: eventsError.message }, { status: 500 })

  // photo: when the check-in photo was taken, null without one
  const days = await Promise.all((events ?? []).map(async (event) => {
    const [roster, photos] = await Promise.all([loadRoster(db, event.id, COLUMNS), photoVersions(db, event.id)])
    return { event, roster, photos }
  }))
  const rosterError = days.find((d) => d.roster.error)?.roster.error
  if (rosterError) return NextResponse.json({ error: rosterError.message }, { status: 500 })

  return NextResponse.json(
    {
      events: days.map(({ event, roster, photos }) => ({ ...event, players: roster.players.map((p) => ({ ...p, photo: photos?.[String(p.id)] ?? null })) })),
      payment: getEventOverride(slug).payment ?? null,
      photosFailed: days.some((d) => d.photos === null),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
