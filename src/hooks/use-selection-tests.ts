'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { TEST_FIELDS, type SelectionTestPlayer, type TestField } from '@/lib/selection-tests'
import { createScoreQueue, mergeFetched, type SaveOutcome } from '@/lib/score-sync'
import type { SeenScore } from '@/components/invites/score-input'

// Someone else saved this field in between; carries the value stored now
export class ScoreConflictError extends Error {
  current: number | null
  constructor(current: number | null) {
    super('value_conflict')
    this.name = 'ScoreConflictError'
    this.current = current
  }
}

const NO_ANSWER = 'Keine Verbindung. Bitte nochmal versuchen.'

// The answer as an object. One that broke off on the way is no answer: nothing counts as loaded or saved by it.
export const call = async (url: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> => {
  try {
    const res = await fetch(url, { ...init, cache: 'no-store', headers: { 'Content-Type': 'application/json' } })
    const body = await res.json()
    if (typeof body === 'object' && body !== null) return { status: res.status, body }
  } catch {}
  throw new Error(NO_ANSWER)
}
export const failure = ({ status, body }: { status: number; body: Record<string, unknown> }) =>
  new Error(String(body.message || body.error || `Anfrage fehlgeschlagen (${status})`))

// The player wears another number than the page shows; the message asks to check who is meant
export class ShirtChangedError extends Error {}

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

  // Saves one field, queued behind earlier saves of the same field. Every answer puts what the server stored on the
  // page, in order; only the latest save's answer reports back to the input ('stale' for the others). A conflict
  // (someone else changed it) throws the stored value.
  const saveScore = async (playerId: string, field: TestField, value: number | null, seen: SeenScore): Promise<SaveOutcome> => {
    if (!eventId) throw new Error('Kein Event ausgewählt')
    const setField = (v: number | null) => setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, [field]: v } : p)))
    const settled = await queue.run(`${playerId}:${field}`, seen.value, async (expected) => {
      const answer = await call('/api/admin/invites/tests', {
        method: 'PATCH',
        body: JSON.stringify({ eventId, playerId, shirt: seen.shirt, values: { [field]: value }, expected: { [field]: expected } }),
      })
      const { status, body } = answer
      if (body.error === 'shirt_changed') throw new ShirtChangedError(String(body.message))
      // Saved (200), or someone else's value is stored (409): either way the answer names the value stored now
      const row = (status === 200 ? body : status === 409 ? body.current : null) as SelectionTestPlayer | null | undefined
      if (row?.id !== playerId || row[field] === undefined) throw failure(answer)
      return { stored: row[field], conflict: status === 409 && row[field] !== value }
    })
    if (settled.ok) setField(settled.result.stored)
    if (!settled.ok && settled.error instanceof ShirtChangedError) fetchRoster()
    if (!settled.latest) return 'stale'
    if (!settled.ok) throw settled.error
    if (settled.result.conflict) throw new ScoreConflictError(settled.result.stored)
    return 'applied'
  }

  const photoUrl = (playerId: string): string | null =>
    photos?.[playerId] ? `/api/admin/invites/photo?${new URLSearchParams({ event_id: eventId ?? '', player_id: playerId, v: photos[playerId] })}` : null

  return { players, photoUrl, photosFailed: photos === null, isLoading, error, migrationPending, refetch: fetchRoster, saveScore }
}
