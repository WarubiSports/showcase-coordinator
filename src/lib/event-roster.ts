import type { createAdminClient } from '@/lib/supabase-admin'

// Who is on an event's pitch-side lists (tests, evaluations, check-in photos): the accepted invites of a selection
// game, plus everyone who signed up without an invite, through the public form or added by staff (808 showcase,
// 27.12.2026). The invite form marks its own sign-ups created_by 'invite'; those count only while accepted.

type Db = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>
type DbError = { message: string } | null

const NOT_FROM_INVITE = 'created_by.is.null,created_by.neq.invite'

export const loadRoster = async (db: Db, eventId: string, columns: string): Promise<{ players: Row[]; error: DbError }> => {
  const [invited, direct] = await Promise.all([
    db
      .from('showcase_invites')
      .select(`player_id, player:showcase_players(${columns})`)
      .eq('event_id', eventId)
      .eq('status', 'accepted')
      .not('player_id', 'is', null),
    db.from('showcase_players').select(columns).eq('event_id', eventId).or(NOT_FROM_INVITE),
  ])
  const error = invited.error ?? direct.error
  if (error) return { players: [], error }
  const rows = [
    ...((invited.data ?? []) as unknown as { player: Row | null }[]).flatMap((r) => (r.player ? [r.player] : [])),
    ...((direct.data ?? []) as unknown as Row[]),
  ]
  return { players: [...new Map(rows.map((r) => [String(r.id), r])).values()], error: null }
}

export const isOnRoster = async (db: Db, eventId: string, playerId: string): Promise<{ onRoster: boolean; error: DbError }> => {
  const [invited, direct] = await Promise.all([
    db.from('showcase_invites').select('id').eq('event_id', eventId).eq('player_id', playerId).eq('status', 'accepted').limit(1),
    db.from('showcase_players').select('id').eq('event_id', eventId).eq('id', playerId).or(NOT_FROM_INVITE).limit(1),
  ])
  const error = invited.error ?? direct.error
  return { onRoster: !error && !!(invited.data?.length || direct.data?.length), error }
}

// Did the player get another shirt number since the tester's page was loaded? Testers find players by number, so a
// value or note entered under the old number may be meant for whoever wears it now. No number on the page: no doubt.
export const shirtChanged = async (db: Db, playerId: string, shown: unknown): Promise<{ changed: boolean; now?: number | null; error: DbError }> => {
  if (typeof shown !== 'number') return { changed: false, error: null }
  const { data, error } = await db.from('showcase_players').select('jersey_number').eq('id', playerId).maybeSingle()
  return { changed: !error && data?.jersey_number !== shown, now: data?.jersey_number ?? null, error }
}
// shirt: the number now, for the question to the tester
export const shirtChangedAnswer = (now: number | null | undefined) => ({
  error: 'shirt_changed', message: 'Die Trikotnummer wurde inzwischen geändert. Bitte die Seite neu laden.', shirt: now ?? null,
})
