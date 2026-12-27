'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { call, failure, sendForShirt, type Answer } from '@/lib/staff-api'
import { createTouchClock, mergeFetchedEntries, type EvaluationEntry, type EvaluationInput } from '@/lib/selection-evaluation'

// The own note was saved elsewhere since this form was loaded; carries the version stored now
export class VersionConflictError extends Error {
  version: number
  constructor(message: string, version: number) {
    super(message)
    this.version = version
  }
}

// All evaluations of the event's Kader, and who is writing (null under the basic-auth login: read-only).
// onShirtMoved: a save found the player under another shirt number than the page shows
export const useEvaluations = (eventId: string | undefined, onShirtMoved: () => void) => {
  const [entries, setEntries] = useState<EvaluationEntry[]>([])
  const [scout, setScout] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [clock] = useState(createTouchClock)
  const lastLoad = useRef(0)
  // The login this page writes under, from the first load on
  const writer = useRef<string | null | undefined>(undefined)

  // A reload keeps own notes saved or saving since it started, and an older reload answering late is dropped
  const fetchEntries = useCallback(async () => {
    const load = ++lastLoad.current
    const since = clock.now()
    setError(null)
    if (!eventId) { setEntries([]); return }
    try {
      const answer = await call(`/api/admin/invites/evaluations?event_id=${encodeURIComponent(eventId)}`)
      if (answer.status !== 200 || !Array.isArray(answer.body.entries)) throw failure(answer)
      const body = answer.body as unknown as { scout: string | null; writer: string | null; entries: EvaluationEntry[] }
      if (load !== lastLoad.current) return
      // Someone else signed in on this browser: the forms here stay the first writer's, the server refuses to save them
      if (writer.current !== undefined && writer.current !== body.writer) {
        throw new Error(`Inzwischen ist ${body.scout ?? 'der Admin-Zugang'} angemeldet. Bitte die Seite neu laden.`)
      }
      writer.current = body.writer
      setEntries((prev) => mergeFetchedEntries(body.entries, prev, body.scout, (playerId) => clock.touchedSince(playerId, since)))
      setScout(body.scout)
    } catch (err) {
      if (load === lastLoad.current) setError(err instanceof Error ? err.message : 'Bewertungen konnten nicht geladen werden')
    }
  }, [eventId, clock])

  useEffect(() => {
    fetchEntries()
  }, [fetchEntries])

  // Saves the own note, with the shirt number and the login the form was opened with. A version conflict reloads the notes
  // (the form keeps its edits and takes the new version as its save base) and throws the German explanation.
  const saveEvaluation = async (player: { id: string; name: string }, note: EvaluationInput, expectedVersion: number, shirt: number | null): Promise<number> => {
    if (!eventId) throw new Error('Kein Event ausgewählt')
    const playerId = player.id
    clock.touch(playerId)
    let answer: Answer
    try {
      answer = await sendForShirt('/api/admin/invites/evaluations', 'POST',
        { eventId, playerId, expectedVersion, note, writer: writer.current }, player.name, shirt, onShirtMoved)
    } finally {
      // settled: a reload started from here on takes the server's own note again
      clock.touch(playerId)
    }
    const { status, body } = answer
    if (status === 409) {
      await fetchEntries()
      throw new VersionConflictError(String(body.message || 'Inzwischen woanders gespeichert, bitte prüfen'), Number(body.currentVersion ?? 0))
    }
    if (status !== 200 || body.playerId !== playerId || typeof body.version !== 'number') throw failure(answer)
    const saved = body as unknown as EvaluationEntry
    setEntries((prev) => [saved, ...prev.filter((e) => !(e.playerId === saved.playerId && e.scout === saved.scout))])
    return saved.version
  }

  return { entries, scout, error, refetch: fetchEntries, saveEvaluation }
}
