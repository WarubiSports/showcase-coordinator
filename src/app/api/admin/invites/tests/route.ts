import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase-admin'
import { adminOrStaffAuth } from '@/lib/staff-auth'
import { dbError } from '@/lib/invite-db'
import { isSameOriginJsonRequest } from '@/lib/admin-db-core'
import { isOnRoster, loadRoster, shirtChanged, shirtChangedAnswer } from '@/lib/event-roster'
import { photoVersions } from '@/lib/checkin-photo'
import { TEST_FIELDS, isTestsMigrationPending, parseExpected, parseTestValues, sortRoster, toTestPlayer } from '@/lib/selection-tests'

export const dynamic = 'force-dynamic'

// Pitch-side test scores for one event's Kader (accepted invites and direct sign-ups, see event-roster): read all,
// save one player's fields.
// Admin basic auth or a Staff App login (middleware + here), like the other invite routes.

const PLAYER_COLUMNS = 'id, name, position, jersey_number'
const WITH_TESTS = `${PLAYER_COLUMNS}, ${TEST_FIELDS.join(', ')}`
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const MIGRATION_PENDING = {
  error: 'migration_pending',
  message: 'Die Test-Felder fehlen noch in der Datenbank (Migration 20261029000001_selection_tests.sql). Speichern geht erst danach.',
}

// Same gate as /api/admin/db: a cross-site form could replay cached Basic credentials
const crossSite = (req: NextRequest) =>
  isSameOriginJsonRequest(req) ? null : NextResponse.json({ error: 'Same-origin JSON request required' }, { status: 403 })

export async function GET(req: NextRequest) {
  const { denied } = await adminOrStaffAuth(req)
  if (denied) return denied
  const eventId = req.nextUrl.searchParams.get('event_id')
  if (!eventId || !UUID.test(eventId)) return NextResponse.json({ error: 'event_id required' }, { status: 400 })

  // Before the migration the new columns are missing: the roster still loads, every test value reads null
  const db = createAdminClient()
  let migrationPending = false
  let { players, error } = await loadRoster(db, eventId, WITH_TESTS)
  if (error && isTestsMigrationPending(error.message)) {
    migrationPending = true
    ;({ players, error } = await loadRoster(db, eventId, PLAYER_COLUMNS))
  }
  if (error) return dbError(error.message)

  // photos: when each player's check-in photo was taken, for those who have one; null when the folder did not answer
  return NextResponse.json(
    { players: sortRoster(players.map(toTestPlayer)), photos: await photoVersions(db, eventId), migrationPending },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function PATCH(req: NextRequest) {
  const { denied: authDenied } = await adminOrStaffAuth(req)
  const denied = authDenied ?? crossSite(req)
  if (denied) return denied
  const body = await req.json().catch(() => null)
  const eventId = body?.eventId
  const playerId = body?.playerId
  if (typeof eventId !== 'string' || !UUID.test(eventId) || typeof playerId !== 'string' || !UUID.test(playerId)) {
    return NextResponse.json({ error: 'eventId und playerId fehlen' }, { status: 400 })
  }
  // Only the whitelisted test columns, each validated; nothing else from the body reaches the update
  const parsed = parseTestValues(body?.values)
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const base = parseExpected(parsed.values, body?.expected)
  if ('error' in base) return NextResponse.json({ error: base.error }, { status: 400 })

  const db = createAdminClient()
  // Only a player of this event's Kader
  const { onRoster, error: rosterError } = await isOnRoster(db, eventId, playerId)
  if (rosterError) return dbError(rosterError.message)
  if (!onRoster) return NextResponse.json({ error: 'Spieler ist nicht im Kader dieses Events' }, { status: 404 })
  const shirt = await shirtChanged(db, playerId, body?.shirt)
  if (shirt.error) return dbError(shirt.error.message)
  if (shirt.changed) return NextResponse.json(shirtChangedAnswer(shirt.now), { status: 409 })

  // One statement, and only while each changed field still holds the value the client saw (two testers on one
  // attempt never overwrite each other unseen). Before the migration the new columns are missing, so it fails as a
  // whole and writes nothing.
  let update = db
    .from('showcase_players')
    .update({ ...parsed.values, updated_at: new Date().toISOString() })
    .eq('id', playerId)
    .eq('event_id', eventId)
  for (const [field, seen] of Object.entries(base.expected)) update = seen === null ? update.is(field, null) : update.eq(field, seen)
  const { data, error } = await update.select(WITH_TESTS).maybeSingle()
  if (error && isTestsMigrationPending(error.message)) return NextResponse.json(MIGRATION_PENDING, { status: 503 })
  if (error) return dbError(error.message)
  if (data) return NextResponse.json(toTestPlayer(data as unknown as Record<string, unknown>))

  // Nothing matched: someone changed a value in between (or the row is gone). Answer with what is stored now.
  const { data: now, error: readError } = await db.from('showcase_players').select(WITH_TESTS).eq('id', playerId).eq('event_id', eventId).maybeSingle()
  if (readError) return dbError(readError.message)
  if (!now) return NextResponse.json({ error: 'Spieler nicht gefunden' }, { status: 404 })
  return NextResponse.json(
    { error: 'value_conflict', message: 'Wert wurde inzwischen von jemand anderem geändert', current: toTestPlayer(now as unknown as Record<string, unknown>) },
    { status: 409 },
  )
}
