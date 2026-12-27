import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { isValidOrganizerKey, organizerSlugs } from '@/lib/organizer-link'
import { UUID } from '@/lib/checkin'

type Db = ReturnType<typeof createAdminClient>
export type OrganizerPlayerAccess = { denied: NextResponse } | { denied: null; db: Db; player: { id: string; event_id: string } }

// The one sign-up an organizer request is about: the link's key must be valid, and the player must be signed up for
// an event the link covers (e.g. boys and girls day)
export const organizerPlayer = async (req: NextRequest, slug: string, id: string): Promise<OrganizerPlayerAccess> => {
  if (!isValidOrganizerKey(slug, req.nextUrl.searchParams.get('key'))) {
    return { denied: NextResponse.json({ error: 'Invalid or expired link' }, { status: 403 }) }
  }
  const notFound = { denied: NextResponse.json({ error: 'Registration not found' }, { status: 404 }) }
  if (!UUID.test(id)) return notFound

  const db = createAdminClient()
  const { data: events, error: eventsError } = await db.from('showcase_events').select('id').in('slug', organizerSlugs(slug))
  if (eventsError) return { denied: NextResponse.json({ error: eventsError.message }, { status: 500 }) }
  const { data, error } = await db
    .from('showcase_players')
    .select('id, event_id')
    .eq('id', id)
    .in('event_id', (events ?? []).map((e) => e.id))
    .maybeSingle()
  if (error) return { denied: NextResponse.json({ error: error.message }, { status: 500 }) }
  return data ? { denied: null, db, player: data as { id: string; event_id: string } } : notFound
}
