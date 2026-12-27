import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { isValidOrganizerKey, organizerSlugs } from '@/lib/organizer-link'
import { UUID } from '@/lib/checkin'

type Db = ReturnType<typeof createAdminClient>

// The one sign-up an organizer request is about: the link's key must be valid, and the player must belong to an event
// the link covers (e.g. boys and girls day)
export const organizerPlayer = async (
  req: NextRequest, slug: string, id: string,
): Promise<{ denied: NextResponse } | { denied: null; db: Db; player: { id: string; event_id: string } }> => {
  const refuse = (error: string, status: number) => ({ denied: NextResponse.json({ error }, { status }) })
  if (!isValidOrganizerKey(slug, req.nextUrl.searchParams.get('key'))) return refuse('Invalid or expired link', 403)
  if (!UUID.test(id)) return refuse('Registration not found', 404)

  const db = createAdminClient()
  const { data: events, error: eventsError } = await db.from('showcase_events').select('id').in('slug', organizerSlugs(slug))
  if (eventsError) return refuse(eventsError.message, 500)
  const { data: player, error } = await db
    .from('showcase_players')
    .select('id, event_id')
    .eq('id', id)
    .in('event_id', (events ?? []).map((e) => e.id))
    .maybeSingle()
  if (error) return refuse(error.message, 500)
  return player ? { denied: null, db, player } : refuse('Registration not found', 404)
}
