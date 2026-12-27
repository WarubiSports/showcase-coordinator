'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { TEST_FIELDS, fieldLabel, formatScore, type SelectionTestPlayer, type TestField } from '@/lib/selection-tests'
import { createScoreQueue, mergeFetched, type SaveOutcome } from '@/lib/score-sync'
import { Declined, call, failure, sendForShirt } from '@/lib/staff-api'
import type { SeenScore } from '@/components/invites/score-input'

// The Kader of one event with its test values; each save writes one field of one player
export const useSelectionTests = (eventId: string | undefined) => {
  const [players, setPlayers] = useState<SelectionTestPlayer[]>([])
  // Which check-in photo each player has, by player id; no entry: no photo; null: could not be loaded
  const [photos, setPhotos] = useState<Record<string, string> | null>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [migrationPending, setMigrationPending] = useState(false)
  const [queue] = useState(createScoreQueue)
  const lastLoad = useRef(0)

  // A reload keeps the fields saved or queued since it started, and an older reload answering late is dropped
  const fetchRoster = useCallback(async () => {
    const load = ++lastLoad.current
    const since = queue.now()
    setIsLoading(true)
    setError(null)
    try {
      if (!eventId) { setPlayers([]); return }
      const answer = await call(`/api/admin/invites/tests?event_id=${encodeURIComponent(eventId)}`)
      if (answer.status !== 200 || !Array.isArray(answer.body.players)) throw failure(answer)
      const body = answer.body as unknown as { players: SelectionTestPlayer[]; photos: Record<string, string> | null; migrationPending: boolean }
      if (load !== lastLoad.current) return
      setPlayers((prev) => mergeFetched(body.players, prev, TEST_FIELDS, (id, f) => queue.touchedSince(`${id}:${f}`, since)))
      setPhotos(body.photos)
      setMigrationPending(body.migrationPending)
    } catch (err) {
      if (load === lastLoad.current) setError(err instanceof Error ? err.message : 'Kader konnte nicht geladen werden')
    } finally {
      if (load === lastLoad.current) setIsLoading(false)
    }
  }, [eventId, queue])

  useEffect(() => {
    fetchRoster()
  }, [fetchRoster])

  // Saves one field, queued behind earlier saves of the same field. What the server stored goes on the page, in order;
  // only the latest save's answer reports back to the input ('stale' for the others). When someone else stored another
  // value or the player's number moved, the tester is asked; no: 'declined', nothing is saved.
  const saveScore = async (player: SelectionTestPlayer, field: TestField, value: number | null, seen: SeenScore): Promise<SaveOutcome> => {
    if (!eventId) throw new Error('Kein Event ausgewählt')
    const settled = await queue.run(`${player.id}:${field}`, seen.value, async (onServer) => {
      let expected = onServer
      let shirt = seen.shirt
      for (;;) {
        const answer = await sendForShirt('/api/admin/invites/tests', 'PATCH',
          { eventId, playerId: player.id, values: { [field]: value }, expected: { [field]: expected } }, player.name, shirt, fetchRoster)
        // Saved (200), or someone else's value is stored (409): either way the answer names the value stored now
        const row = (answer.status === 200 ? answer.body : answer.status === 409 ? answer.body.current : null) as SelectionTestPlayer | null | undefined
        if (row?.id !== player.id || row[field] === undefined) throw failure(answer)
        const stored = row[field]
        setPlayers((prev) => prev.map((p) => (p.id === player.id ? { ...p, [field]: stored } : p)))
        if (answer.status === 200 || stored === value) return { stored, conflict: false }
        if (!window.confirm(`${player.name}, ${fieldLabel(field)}: Inzwischen steht hier ${formatScore(stored) || 'nichts'}. Durch ${formatScore(value) || 'nichts'} ersetzen?`)) throw new Declined()
        expected = stored
        shirt = answer.shirt
      }
    })
    if (!settled.latest) return 'stale'
    if (settled.ok) return 'applied'
    if (settled.error instanceof Declined) return 'declined'
    throw settled.error
  }

  const photoUrl = (playerId: string): string | null =>
    photos?.[playerId] ? `/api/admin/invites/photo?${new URLSearchParams({ event_id: eventId ?? '', player_id: playerId, v: photos[playerId] })}` : null

  return { players, photoUrl, photosFailed: photos === null, isLoading, error, migrationPending, refetch: fetchRoster, saveScore }
}
